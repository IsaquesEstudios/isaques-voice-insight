// Atendente por IA (receptivo): configuração por linha SIP do usuário.
// Grava no banco do painel e envia para o backend LiveKit
// (POST /api/livekit/configurar-receptivo).

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAcesso } from "@/lib/acesso-middleware";

const e164 = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Use o formato E.164, ex: +5511999999999");

export type AtendenteIaConfig = {
  sip_trunk_id: string;
  telefone: string;
  nome: string;
  usar_ia: boolean;
  saudacao: string;
  /** Vazio = a linha ainda usa o texto antigo ou não foi configurada. */
  id_assistente: string;
  tem_texto_antigo: boolean;
  numeros_transferencia: Record<string, string>;
  numero_transferencia_padrao: string | null;
};


/** Linhas SIP do usuário + configuração de atendimento salva. */
export const listarAtendentesIa = createServerFn({ method: "GET" })
  .middleware([requireAcesso])
  .handler(async ({ context }) => {
    const { supabaseAdmin: externo } = await import("@/integrations/supabase/admin.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = externo as any;
    const { data: linhas, error } = await db
      .from("configuracoes_sip")
      .select("id, nome_identificacao, telefone_associado, livekit_trunk_id, sip_trunk_id")
      .eq("user_id", context.userId)
      .order("criado_em", { ascending: false });

    if (error) {
      return { ok: false as const, erro: error.message, itens: [] as AtendenteIaConfig[] };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    const { data: configs } = await supabaseAdmin
      .from("atendentes_ia")
      .select("*")
      .eq("user_id", context.userId);

    const porTrunk = new Map<string, Record<string, unknown>>();
    for (const c of (configs ?? []) as Record<string, unknown>[]) {
      porTrunk.set(String(c.sip_trunk_id), c);
    }

    const itens: AtendenteIaConfig[] = ((linhas ?? []) as Record<string, unknown>[]).map((l) => {
      const trunk = String(l.livekit_trunk_id ?? l.sip_trunk_id ?? "");
      const c = porTrunk.get(trunk);
      return {
        sip_trunk_id: trunk,
        telefone: String(l.telefone_associado ?? ""),
        nome: String(l.nome_identificacao ?? "Linha"),
        usar_ia: c ? Boolean(c.usar_ia) : true,
        saudacao: String(c?.saudacao ?? ""),
        id_assistente: String(c?.id_assistente ?? ""),
        tem_texto_antigo: !!String(c?.prompt ?? "").trim(),
        numeros_transferencia:
          (c?.numeros_transferencia as Record<string, string> | undefined) ?? {},
        numero_transferencia_padrao: (c?.numero_transferencia_padrao as string | null) ?? null,
      };
    });

    return { ok: true as const, itens };
  });

export const salvarAtendenteIa = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input) =>
    z
      .object({
        sip_trunk_id: z.string().trim().min(1, "Linha sem tronco SIP (ST_...) cadastrado."),
        telefone: z.string().trim().optional(),
        nome: z.string().trim().optional(),
        usar_ia: z.boolean(),
        saudacao: z.string().trim().max(1000).default(""),
        id_assistente: z.union([z.string().uuid(), z.literal("")]).default(""),
        numeros_transferencia: z.record(z.string().trim().min(1), e164).default({}),
        numero_transferencia_padrao: z
          .union([e164, z.literal("")])
          .optional()
          .transform((v) => (v ? v : undefined)),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // O número vem da linha cadastrada nesta conta, nunca do que o navegador informou.
    const { linhaDaConta, numeroDeOutraConta } = await import("./linha-sip.server");
    let telefone: string;
    try {
      const linha = await linhaDaConta(context.userId, data.sip_trunk_id);
      if (!linha) return { ok: false as const, erro: "Esta linha não foi encontrada na sua conta." };
      telefone = linha.telefone;
      if (telefone && (await numeroDeOutraConta(context.userId, telefone)))
        return { ok: false as const, erro: "Este número já está cadastrado em outra conta." };
    } catch (e) {
      return { ok: false as const, erro: (e as Error).message };
    }
    const { aplicarRecepcao, semColunaAgente, SQL_RECEPCAO } = await import("./receptivo.server");
    const { lerAgente } = await import("./agente-ligacao.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    // A coluna `id_assistente` não consta nos tipos gerados.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const banco = supabaseAdmin as any;
    const { data: salva, error: falhaLer } = await supabaseAdmin
      .from("atendentes_ia").select("*").eq("user_id", context.userId).eq("sip_trunk_id", data.sip_trunk_id).maybeSingle();
    if (falhaLer) return { ok: false as const, erro: "Não foi possível ler a configuração desta linha. Tente novamente." };
    try {
      if (data.id_assistente && !(await lerAgente(context.userId, data.id_assistente))) return { ok: false as const, erro: "O agente escolhido não existe mais. Escolha outro." };
    } catch (e) {
      return { ok: false as const, erro: (e as Error).message };
    }
    if (data.usar_ia && !data.id_assistente && !salva?.prompt?.trim()) return { ok: false as const, erro: "Escolha o agente de IA que vai atender este número." };

    // O texto e a voz antigos ficam guardados na linha; não são enviados aqui.
    const linha = {
      user_id: context.userId,
      sip_trunk_id: data.sip_trunk_id,
      telefone: telefone || null,
      nome: data.nome ?? null,
      usar_ia: data.usar_ia,
      saudacao: data.saudacao,
      numeros_transferencia: data.numeros_transferencia,
      numero_transferencia_padrao: data.numero_transferencia_padrao ?? null,
    };
    const gravar = (l: object) => banco.from("atendentes_ia").upsert(l, { onConflict: "user_id,sip_trunk_id" });
    let { error } = await gravar({ ...linha, id_assistente: data.id_assistente || null });
    if (semColunaAgente(error)) {
      if (data.id_assistente) return { ok: false as const, erro: SQL_RECEPCAO };
      ({ error } = await gravar(linha));
    }
    if (error) return { ok: false as const, erro: `Não foi possível salvar: ${error.message}` };

    // Configura o recebimento de chamadas no LiveKit (tronco de entrada + regra de roteamento).
    try {
      await aplicarRecepcao({ ...linha, id_assistente: data.id_assistente || null, prompt: salva?.prompt ?? "", voz_id: salva?.voz_id ?? null });
    } catch (e) {
      return { ok: false as const, erro: `Configuração salva, mas o recebimento de chamadas falhou: ${e instanceof Error ? e.message : String(e)}` };
    }

    return { ok: true as const, mensagem: "Atendente configurado com sucesso!" };
  });
