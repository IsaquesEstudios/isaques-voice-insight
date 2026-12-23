import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { exigirPaginaSemAssinatura } from "@/lib/permissao-middleware";
import { COMISSAO_AFILIADO, nomePlano, valorPlano } from "@/lib/planos";

const AVISO_SQL =
  "As tabelas de afiliados ainda não existem no banco externo. Rode o SQL de afiliados no SQL Editor.";

function tabelaAusente(error: { code?: string; message?: string } | null) {
  return (
    error?.code === "PGRST205" ||
    error?.code === "42P01" ||
    /schema cache|does not exist/i.test(error?.message ?? "")
  );
}

async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}

/** Código = 6 primeiros caracteres do ID da conta + 4 aleatórios (identifica o dono do link). */
function novoCodigo(userId: string) {
  const conta = userId.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 6);
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return conta + Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

const ATIVOS = new Set(["active", "trialing", "past_due"]);

export type PainelAfiliado = {
  pendenteSql: boolean;
  links: { id: string; codigo: string; rotulo: string; cliques: number; cadastros: number; ativos: number; createdAt: string }[];
  indicados: {
    id: string;
    nome: string;
    email: string;
    link: string;
    plano: string;
    status: "ativo" | "cancelado" | "sem_assinatura";
    comissaoMensal: number;
    createdAt: string;
  }[];
  totais: { cadastros: number; ativos: number; comissaoMensal: number; cliques: number };
  grafico: { mes: string; valor: number }[];
};

const vazio: PainelAfiliado = {
  pendenteSql: false,
  links: [],
  indicados: [],
  totais: { cadastros: 0, ativos: 0, comissaoMensal: 0, cliques: 0 },
  grafico: [],
};

export const getPainelAfiliado = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/ganhe-conosco")])
  .inputValidator((data: { environment: "sandbox" | "live" }) => data)
  .handler(async ({ data, context }): Promise<PainelAfiliado> => {
    const chatDb = await db();
    const { userId } = context;

    let { data: links, error: linksErr } = await chatDb
      .from("afiliado_links")
      .select("id, codigo, rotulo, cliques, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });
    if (tabelaAusente(linksErr)) return { ...vazio, pendenteSql: true };
    if (linksErr) throw new Error(linksErr.message);

    // Todo usuário ganha um link principal automaticamente.
    if (!links || links.length === 0) {
      const { data: criado, error } = await chatDb
        .from("afiliado_links")
        .insert({ user_id: userId, codigo: novoCodigo(userId), rotulo: "Link principal" })
        .select("id, codigo, rotulo, cliques, created_at")
        .single();
      if (error) throw new Error(error.message);
      links = [criado];
    }

    const { data: indicacoes, error: indErr } = await chatDb
      .from("afiliado_indicacoes")
      .select("id, link_id, indicado_user_id, indicado_email, indicado_nome, created_at")
      .eq("afiliado_user_id", userId)
      .order("created_at", { ascending: false });
    if (indErr) throw new Error(indErr.message);

    const ids = (indicacoes ?? []).map((i) => i.indicado_user_id);
    const assinaturasPorUser = new Map<string, { status: string; price_id: string; created_at: string; canceled_at: string | null }[]>();
    if (ids.length) {
      const { data: subs, error: subErr } = await chatDb
        .from("assinaturas")
        .select("user_id, status, price_id, created_at, canceled_at")
        .in("user_id", ids)
        .not("stripe_subscription_id", "like", "cortesia:%")
        .eq("environment", data.environment);
      if (subErr && !tabelaAusente(subErr)) throw new Error(subErr.message);
      for (const s of subs ?? []) {
        const arr = assinaturasPorUser.get(s.user_id) ?? [];
        arr.push(s);
        assinaturasPorUser.set(s.user_id, arr);
      }
    }

    const linkPorId = new Map((links ?? []).map((l) => [l.id, l]));
    const indicados: PainelAfiliado["indicados"] = (indicacoes ?? []).map((i) => {
      const subs = assinaturasPorUser.get(i.indicado_user_id) ?? [];
      const ativa = subs.find((s) => ATIVOS.has(s.status));
      const ultima = ativa ?? subs.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const status = ativa ? "ativo" : ultima ? "cancelado" : "sem_assinatura";
      return {
        id: i.id,
        nome: i.indicado_nome ?? "",
        email: i.indicado_email ?? "",
        link: (i.link_id && linkPorId.get(i.link_id)?.rotulo) || "—",
        plano: ultima ? nomePlano(ultima.price_id) : "—",
        status,
        comissaoMensal: ativa ? Math.round(valorPlano(ativa.price_id) * COMISSAO_AFILIADO * 100) / 100 : 0,
        createdAt: i.created_at,
      };
    });

    // Gráfico: comissão estimada por mês (últimos 6 meses + próximos 3, projetando os ativos).
    const agora = new Date();
    const grafico: PainelAfiliado["grafico"] = [];
    const todas = [...assinaturasPorUser.values()].flat();
    for (let offset = -5; offset <= 3; offset++) {
      const inicio = new Date(agora.getFullYear(), agora.getMonth() + offset, 1);
      const fim = new Date(agora.getFullYear(), agora.getMonth() + offset + 1, 1);
      let valor = 0;
      for (const s of todas) {
        const criada = new Date(s.created_at);
        const cancelada = s.canceled_at ? new Date(s.canceled_at) : null;
        const ativaAgora = ATIVOS.has(s.status);
        if (criada >= fim) continue;
        if (offset > 0 && !ativaAgora) continue;
        if (cancelada && cancelada < inicio) continue;
        if (!cancelada && !ativaAgora && offset <= 0) {
          // Encerrada sem data registrada: conta só até o mês de criação.
          if (criada < inicio) continue;
        }
        valor += valorPlano(s.price_id) * COMISSAO_AFILIADO;
      }
      grafico.push({
        mes: inicio.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }),
        valor: Math.round(valor * 100) / 100,
      });
    }

    const linksOut = (links ?? []).map((l) => {
      const doLink = indicados.filter((_, idx) => indicacoes?.[idx]?.link_id === l.id);
      return {
        id: l.id,
        codigo: l.codigo,
        rotulo: l.rotulo,
        cliques: l.cliques ?? 0,
        cadastros: doLink.length,
        ativos: doLink.filter((d) => d.status === "ativo").length,
        createdAt: l.created_at,
      };
    });

    return {
      pendenteSql: false,
      links: linksOut,
      indicados,
      totais: {
        cadastros: indicados.length,
        ativos: indicados.filter((i) => i.status === "ativo").length,
        comissaoMensal: Math.round(indicados.reduce((t, i) => t + i.comissaoMensal, 0) * 100) / 100,
        cliques: linksOut.reduce((t, l) => t + l.cliques, 0),
      },
      grafico,
    };
  });

export const criarLinkAfiliado = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/ganhe-conosco")])
  .inputValidator((input: unknown) => z.object({ rotulo: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { error } = await chatDb
      .from("afiliado_links")
      .insert({ user_id: context.userId, codigo: novoCodigo(context.userId), rotulo: data.rotulo });
    if (tabelaAusente(error)) throw new Error(AVISO_SQL);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const excluirLinkAfiliado = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/ganhe-conosco")])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { error } = await chatDb
      .from("afiliado_links")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Público: conta um clique quando alguém abre o link de convite. */
export const registrarCliqueAfiliado = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ codigo: z.string().regex(/^[a-z0-9]{6,12}$/) }).parse(input))
  .handler(async ({ data }) => {
    try {
      const chatDb = await db();
      await chatDb.rpc("incrementar_clique_afiliado", { _codigo: data.codigo });
    } catch {
      // Clique é só estatística; nunca quebra a página.
    }
    return { ok: true as const };
  });

/** Vincula a conta logada ao afiliado do link (uma única vez, nunca a si mesmo). */
export const registrarIndicacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ codigo: z.string().regex(/^[a-z0-9]{6,12}$/) }).parse(input))
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { userId, claims } = context;
    const { data: link, error } = await chatDb
      .from("afiliado_links")
      .select("id, user_id")
      .eq("codigo", data.codigo)
      .maybeSingle();
    if (error || !link) return { ok: false as const };
    if (link.user_id === userId) return { ok: false as const };

    const c = claims as { email?: string; user_metadata?: { full_name?: string } } | null;
    const { error: insErr } = await chatDb.from("afiliado_indicacoes").insert({
      afiliado_user_id: link.user_id,
      link_id: link.id,
      indicado_user_id: userId,
      indicado_email: c?.email ?? null,
      indicado_nome: c?.user_metadata?.full_name ?? null,
    });
    // Já indicado antes (unique) → mantém o primeiro afiliado.
    return { ok: !insErr };
  });
