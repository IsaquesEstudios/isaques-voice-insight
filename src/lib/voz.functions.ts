import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { podeAcessar } from "./equipe";
import { exigirPaginaSemAssinatura } from "./permissao-middleware";
import { MENSALIDADE_NUMERO, REAL, RECARGA_MAXIMA, RECARGA_MINIMA } from "./voz-tarifas";
import type { ResultadoIa } from "./ligacao-ia";
import { pedidoNumero, type PedidoNumero } from "./voz-numero";
import type { PreviaPlanoVoz } from "./contas-extras.server";

const ambiente = z.enum(["sandbox", "live"]);

export type NumeroVoz = { id: string; ddd: string; status: "em_analise" | "correcao" | "ativo" | "suspenso" | "recusado" | "cancelado"; numero: string | null; mensal: number; pago_ate: string | null; motivo: string | null; escolhido: string | null; cancelar: boolean };
export type LancamentoVoz = { id: string; tipo: string; valor: number; saldo_apos: number; descricao: string; criado_em: string };
export type SituacaoVoz = { ativa: false } | {
  ativa: true; plano: boolean; isento: boolean; vendaDeNumeros: boolean; saldo: number; disponivel: number; limiteDiario: number; gastoHoje: number; segundosMes: number;
  extrato: LancamentoVoz[]; numeros: NumeroVoz[];
  /** Só para o dono do sistema (VOZ_ADMIN_EMAIL). */
  operadora: { saldo: number | null; parados: { id: string; ddd: string; falha: string; criado_em: string }[] } | null;
};

export const situacaoVoz = createServerFn({ method: "GET" })
  .middleware([exigirPaginaSemAssinatura(["/cobranca", "/ligacao-numeros"])])
  .handler(async ({ context }): Promise<SituacaoVoz> => {
    const { bancoVoz, resumoVoz, temPlanoVoz, vendaDeNumerosAtiva, vozAtiva } = await import("./voz.server");
    if (!vozAtiva()) return { ativa: false };
    const banco = await bancoVoz();
    const admin = process.env["VOZ_ADMIN_EMAIL"]?.trim().toLowerCase();
    const email = (context.claims as { email?: string } | null)?.email?.toLowerCase();
    const verOperadora = !!admin && admin === email && vendaDeNumerosAtiva();
    const [r, plano, extrato, numeros, operadora] = await Promise.all([
      resumoVoz(context.userId),
      temPlanoVoz(context.userId),
      banco.from("voz_lancamentos").select("id, tipo, valor, saldo_apos, descricao, criado_em").eq("user_id", context.userId).order("criado_em", { ascending: false }).limit(50),
      banco.from("voz_numeros").select("id, ddd, status, numero, mensal, pago_ate, motivo, escolhido, cancelar").eq("user_id", context.userId).order("criado_em", { ascending: false }).limit(50),
      verOperadora ? import("./telnyx.server").then((t) => t.situacaoOperadora()).catch(() => null) : null,
    ]);
    const verExtrato = podeAcessar("/cobranca", { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] });
    if (extrato.error || numeros.error) throw new Error("Não foi possível carregar o saldo de ligações.");
    return {
      ativa: true, plano, isento: r.isento, vendaDeNumeros: vendaDeNumerosAtiva(), saldo: r.saldo, disponivel: r.saldo - r.reservado,
      limiteDiario: r.limite_diario, gastoHoje: r.gasto_hoje, segundosMes: r.segundos_mes, extrato: verExtrato ? extrato.data ?? [] : [], numeros: numeros.data ?? [], operadora,
    };
  });

/** Abre o pagamento por Pix dentro do painel. O saldo só entra quando a Stripe confirma. */
export const criarRecargaPix = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((i) => z.object({ reais: z.number().int("Informe um valor sem centavos.").min(RECARGA_MINIMA, `A recarga mínima é de R$ ${RECARGA_MINIMA}.`).max(RECARGA_MAXIMA, `A recarga máxima é de R$ ${RECARGA_MAXIMA}.`), returnUrl: z.string().url(), environment: ambiente }).parse(i))
  .handler(async ({ data, context }): Promise<{ clientSecret: string } | { error: string }> => {
    const { createStripeClient, getStripeErrorMessage } = await import("./stripe.server");
    try {
      const { temPlanoVoz, vozAtiva } = await import("./voz.server");
      if (!vozAtiva() || !(await temPlanoVoz(context.userId))) throw new Error("Contrate o Plano Omniasyn Voz antes de recarregar.");
      const { ambienteCobranca } = await import("./acesso.server");
      if (data.environment !== ambienteCobranca()) throw new Error("Ambiente de pagamento inválido.");
      const stripe = createStripeClient(data.environment);
      const { resolveOrCreateCustomer } = await import("./cliente-stripe.server");
      const email = (context.claims as { email?: string } | null)?.email;
      const customer = await resolveOrCreateCustomer(stripe, { ...(context.isPrincipal && email ? { email } : {}), userId: context.userId });
      const metadata = { tipo: "voz_recarga", userId: context.userId };
      const sessao = await stripe.checkout.sessions.create({
        mode: "payment", ui_mode: "embedded_page", return_url: data.returnUrl, customer, metadata,
        payment_method_types: ["pix"], payment_method_options: { pix: { expires_after_seconds: 1800 } }, payment_intent_data: { metadata },
        line_items: [{ quantity: 1, price_data: { currency: "brl", unit_amount: data.reais * 100, product_data: { name: "Saldo para ligações" } } }],
      });
      if (!sessao.client_secret) throw new Error("O pagamento não retornou uma sessão válida.");
      return { clientSecret: sessao.client_secret };
    } catch (e) {
      return { error: getStripeErrorMessage(e) };
    }
  });

export const definirLimiteDiario = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((i) => z.object({ reais: z.number().int("Informe um valor sem centavos.").min(1).max(5000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { bancoVoz, resumoVoz } = await import("./voz.server");
    await resumoVoz(context.userId); // cria a carteira na primeira vez
    const { error } = await (await bancoVoz()).from("voz_carteiras").update({ limite_diario: data.reais * REAL }).eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível salvar o limite.");
    return { ok: true as const };
  });

export const consultarPlanoVoz = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((i) => z.object({ environment: ambiente }).parse(i))
  .handler(async ({ data, context }): Promise<PreviaPlanoVoz> => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode alterar a assinatura.");
    return (await import("./contas-extras.server")).previaPlanoVoz(context.userId, data.environment);
  });

export const contratarPlanoVoz = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((i) => z.object({ token: z.string().max(20_000) }).parse(i))
  .handler(async ({ data, context }) => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode alterar a assinatura.");
    return (await import("./contas-extras.server")).confirmarPlanoVoz(context.userId, data.token);
  });

const cifrarDocumentos = async (data: { documentos: { tipo: string; mime: string; base64: string }[] }) => {
  const { encryptApiKey } = await import("./whatsapp-ai.server");
  return Promise.all(data.documentos.map(async (d) => ({ tipo: d.tipo, mime: d.mime, conteudo: await encryptApiKey(d.base64) })));
};
/** Começa a compra logo depois da resposta; o que faltar, a rotina de cada minuto continua. */
const andarPedido = async (id: string) => {
  const { emSegundoPlano } = await import("./segundo-plano.server");
  const { processarNumeros } = await import("./telnyx.server");
  await emSegundoPlano(processarNumeros(id).catch((e) => console.error("voz número", e instanceof Error ? e.message : e)));
};

/** DDDs em estoque e, com um DDD escolhido, os números à venda agora. */
export const buscarNumeros = createServerFn({ method: "GET" })
  .middleware([exigirPaginaSemAssinatura("/ligacao-numeros")])
  .inputValidator((i) => z.object({ ddd: z.string().regex(/^[1-9][1-9]$/).optional() }).parse(i))
  .handler(async ({ data }): Promise<{ ddds: string[]; numeros: string[] }> => {
    const { vendaDeNumerosAtiva } = await import("./voz.server");
    if (!vendaDeNumerosAtiva()) throw new Error("A compra de números ainda não está disponível.");
    const { dddsComEstoque, numerosDisponiveis } = await import("./telnyx.server");
    try {
      return { ddds: await dddsComEstoque(), numeros: data.ddd ? await numerosDisponiveis(data.ddd) : [] };
    } catch (e) {
      console.error("voz busca", e instanceof Error ? e.message : e);
      throw new Error("Não foi possível consultar os números agora. Tente de novo em instantes.");
    }
  });

export const pedirNumero = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/ligacao-numeros")])
  .inputValidator((i: PedidoNumero & { corrigir?: boolean }) => ({ pedido: pedidoNumero.parse(i), corrigir: i.corrigir === true }))
  .handler(async ({ data: { pedido, corrigir }, context }) => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode comprar um número.");
    const { chamarBanco, temPlanoVoz, vendaDeNumerosAtiva } = await import("./voz.server");
    if (!vendaDeNumerosAtiva()) throw new Error("A compra de números ainda não está disponível.");
    const { encryptApiKey } = await import("./whatsapp-ai.server");
    const { id, numero, documentos: _documentos, aceito: _aceito, ...titular } = pedido;
    const dados = { p_id: id, p_user: context.userId, p_dados: await encryptApiKey(JSON.stringify(titular)), p_documentos: await cifrarDocumentos(pedido) };
    if (corrigir) {
      if (!(await chamarBanco<boolean>("voz_corrigir_numero", dados))) throw new Error("Este pedido não está esperando correção.");
    } else {
      if (!(await temPlanoVoz(context.userId))) throw new Error("Contrate o Plano Omniasyn Voz antes de comprar um número.");
      const r = await chamarBanco<string>("voz_pedir_numero", { ...dados, p_tipo: "fixo", p_ddd: numero.slice(3, 5), p_mensal: MENSALIDADE_NUMERO, p_escolhido: numero });
      if (r === "saldo") return { ok: false as const, erro: "Saldo insuficiente para o primeiro mês do número. Recarregue por Pix e envie de novo." };
      if (r !== "ok") throw new Error("Não foi possível registrar o pedido.");
    }
    await andarPedido(id);
    return { ok: true as const };
  });

/** Cancela no fim do período já pago; até lá, dá para voltar atrás. */
export const cancelarNumero = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/ligacao-numeros")])
  .inputValidator((i) => z.object({ id: z.string().uuid(), cancelar: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode cancelar um número.");
    const { bancoVoz } = await import("./voz.server");
    const { data: feito, error } = await (await bancoVoz()).from("voz_numeros").update({ cancelar: data.cancelar }).eq("id", data.id).eq("user_id", context.userId).in("status", ["ativo", "suspenso"]).select("id");
    if (error || !feito?.length) throw new Error("Não foi possível alterar este número.");
    return { ok: true as const };
  });

export type LigacaoVoz = { id: string; direcao: "saida" | "entrada"; numero: string; origem: string; status: "aberta" | "encerrada" | "nao_atendida"; criada_em: string; segundos: number; custo: number; objetivo: string | null; resultado: ResultadoIa | null; resumo: string | null };
export const historicoLigacoes = createServerFn({ method: "GET" })
  .middleware([exigirPaginaSemAssinatura("/ligacao-historico")])
  .inputValidator((i) => z.object({ direcao: z.enum(["saida", "entrada"]).optional(), antesDe: z.string().datetime({ offset: true }).optional() }).parse(i))
  .handler(async ({ data, context }): Promise<LigacaoVoz[]> => {
    const { bancoVoz, vozAtiva } = await import("./voz.server");
    if (!vozAtiva()) return [];
    let q = (await bancoVoz()).from("voz_chamadas").select("id, direcao, numero, origem, status, criada_em, segundos, custo, objetivo, resultado, resumo").eq("user_id", context.userId);
    if (data.direcao) q = q.eq("direcao", data.direcao);
    if (data.antesDe) q = q.lt("criada_em", data.antesDe);
    const { data: linhas, error } = await q.order("criada_em", { ascending: false }).limit(50);
    if (error) throw new Error("Não foi possível carregar as ligações.");
    return linhas ?? [];
  });

/** O menu mostra o grupo Ligações só depois que o plano de voz é ligado no servidor. */
export const vozNoMenu = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ ativa: (await import("./voz.server")).vozAtiva() }));
