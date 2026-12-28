import { createServerFn } from "@tanstack/react-start";
import { controlePainel, FINALIZACAO_MIN, normalizarFinalizacao } from "@/lib/entrada-whatsapp";
import { z } from "zod";

import { LIMITE_AGENTES } from "@/lib/planos";
import { podeAcessar } from "@/lib/equipe";
import { exigirPagina } from "@/lib/permissao-middleware";
import { normalizarLinkReuniao } from "./reuniao-link";
import { VOZ_DO_AGENTE, vozDoAgenteSchema } from "./ligacao-ia";
import { normalizarTemperatura, promptUnificado, TEMPERATURA_PADRAO } from "./assistente-config";

const agentSchema = z.object({
  id: z.string().uuid().nullable(),
  name: z.string().trim().min(2, "Informe o nome.").max(80),
  area: z.string().trim().min(1, "Informe a área.").max(60),
  mission: z.string().trim().max(500).optional().default(""),
  tone: z.enum(["acolhedor", "formal", "descontraido", "tecnico"]),
  emojiUsage: z.enum(["nunca", "raramente", "frequente"]),
  responseLength: z.enum(["curtas", "medias", "detalhadas"]),
  language: z.enum(["pt-BR", "en", "es", "fr", "it", "de"]).default("pt-BR"),
  restrictions: z.string().trim().max(3000).optional().default(""),
  knowledge: z.string().trim().max(60000),
  temperatura: z.number().min(0).max(1).default(TEMPERATURA_PADRAO),
  /** Ausente = não alterar (ex.: edição pelo MCP). */
  mensagemFinalizacao: z.string().trim().max(1000)
    .refine((v) => !v || normalizarFinalizacao(v).length >= FINALIZACAO_MIN, "Escreva uma mensagem de finalização mais completa, com pelo menos 15 letras, para não ser confundida com uma resposta comum.")
    .optional(),
  captureFields: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  autoAtender: z.boolean().default(true),
  assinarNome: z.boolean().default(false),
  quandoRedirecionar: z.string().trim().max(3000).optional().default(""),
  retornoAusencia: z.boolean().default(false),
  retornoHoras: z.array(z.number().min(1).max(23, "O retorno por ausência aceita até 23 horas.")).max(50).default([]),
  notificarWhatsapp: z.boolean().default(false),
  notificarWhatsappNumeros: z.array(z.string().regex(/^\d{10,15}$/, "Número de WhatsApp inválido.")).max(10).default([]),
  notificarEmail: z.boolean().default(false),
  notificarEmails: z.array(z.string().trim().email("E-mail inválido.")).max(10).default([]),
  reunioes: z.object({
    ativo: z.boolean(),
    duracao: z.number().int().min(15).max(480),
    dias: z.array(z.number().int().min(0).max(6)).max(7),
    inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido."),
    fim: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido."),
    antecedenciaHoras: z.number().int().min(0).max(168),
    intervalo: z.number().int().min(0).max(240),
    linkPadrao: z.string().trim().max(2000).refine((v) => !v || !!normalizarLinkReuniao(v), "Informe um link de reunião válido com https://.").default(""),
  }).refine((r) => !r.ativo || (r.dias.length > 0 && r.fim > r.inicio), "Para reuniões automáticas, escolha ao menos um dia e um horário final depois do inicial.").optional(),
  /** Ausente = não alterar (ex.: edição pelo MCP). */
  voz: vozDoAgenteSchema.optional(),
  assuntos: z.array(z.object({ nome: z.string().trim().min(1, "Informe o nome do assunto.").max(80), gatilhos: z.string().trim().max(500), instrucoes: z.string().trim().min(1, "Preencha as instruções do assunto.").max(20000) })).max(20).default([]),
});

const tabelaAusente = (error: { code?: string | null; message?: string | null } | null) => {
  if (!error) return false;
  const msg = (error.message ?? "").toLowerCase();
  return error.code === "PGRST205" || msg.includes("schema cache") || msg.includes("does not exist");
};

const colunaAusente = (error: { code?: string | null; message?: string | null } | null) =>
  !!error && (error.code === "42703" || error.code === "PGRST204" || /capture_fields|dados_capturados|auto_atender/i.test(error.message ?? ""));

const AVISO_COLUNAS =
  "Para salvar os dados a capturar, rode no banco externo o SQL docs/migrations/20261007_dados_capturados.sql.";

const AVISO_TABELAS =
  "As tabelas de IA ainda não existem no banco externo. Rode o SQL enviado no SQL Editor do seu Supabase externo.";

export const listWhatsappAiAgents = createServerFn({ method: "GET" })
  .middleware([exigirPagina(["/assistentes", "/whatsapp-numeros", "/ligacao", "/campanhas", "/atendente-ia"])])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const base = "id, name, provider, area, mission, tone, emoji_usage, language, response_length, restrictions, knowledge, created_at";
    let { data, error } = await chatDb
      .from("whatsapp_ai_agents")
      .select(`${base}, capture_fields, auto_atender, assinar_nome, quando_redirecionar`)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });
    if (error && (colunaAusente(error) || /assinar_nome|quando_redirecionar/i.test(error.message ?? ""))) {
      ({ data, error } = await chatDb
        .from("whatsapp_ai_agents")
        .select(`${base}, capture_fields, auto_atender`)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }) as never);
    }
    if (error && colunaAusente(error)) {
      ({ data, error } = await chatDb
        .from("whatsapp_ai_agents")
        .select(`${base}, capture_fields`)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }) as never);
    }
    if (error && colunaAusente(error)) {
      ({ data, error } = await chatDb
        .from("whatsapp_ai_agents")
        .select(base)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }) as never);
    }
    if (tabelaAusente(error)) return [];
    if (error) throw new Error(`Não foi possível carregar os assistentes: ${error.message}`);
    const retorno = await chatDb
      .from("whatsapp_ai_agents")
      .select("id, retorno_ausencia, retorno_horas")
      .eq("user_id", context.userId);
    if (!data) return [];
    const notif = await chatDb
      .from("whatsapp_ai_agents")
      .select("id, notificar_whatsapp, notificar_whatsapp_numeros, notificar_email, notificar_emails")
      .eq("user_id", context.userId);
    const ass = await chatDb.from("whatsapp_ai_agents").select("id, assuntos").eq("user_id", context.userId);
    const reu = await chatDb.from("whatsapp_ai_agents").select("id, reunioes").eq("user_id", context.userId);
    const temp = await chatDb.from("whatsapp_ai_agents").select("id, temperatura").eq("user_id", context.userId);
    const fin = await chatDb.from("whatsapp_ai_agents").select("id, mensagem_finalizacao").eq("user_id", context.userId);
    const mapaF = new Map(((fin.error ? [] : fin.data) as { id: string; mensagem_finalizacao: string | null }[]).map((r) => [r.id, r.mensagem_finalizacao ?? ""]));
    const mapaT = new Map(((temp.error ? [] : temp.data) as { id: string; temperatura: unknown }[]).map((r) => [r.id, normalizarTemperatura(r.temperatura)]));
    const mapaR = new Map(((reu.error ? [] : reu.data) as { id: string; reunioes: unknown }[]).map((r) => [r.id, r.reunioes ?? null]));
    const mapaA = new Map(((ass.error ? [] : ass.data) as { id: string; assuntos: unknown }[]).map((r) => [r.id, r.assuntos ?? []]));
    const mapaN = new Map(((notif.error ? [] : notif.data) as { id: string }[]).map((r) => [r.id, r]));
    const mapa = new Map(((retorno.error ? [] : retorno.data) as { id: string; retorno_ausencia: boolean | null; retorno_horas: unknown }[]).map((r) => [r.id, r]));
    const vozes = await (await import("./agente-ligacao.server")).vozesDosAgentes(context.userId);
    return (data as { id: string }[]).map((a) => ({ ...a, voz: vozes.get(a.id) ?? VOZ_DO_AGENTE, retorno_ausencia: mapa.get(a.id)?.retorno_ausencia ?? false, retorno_horas: mapa.get(a.id)?.retorno_horas ?? [], ...(mapaN.get(a.id) ?? {}), assuntos: mapaA.get(a.id) ?? [], reunioes: mapaR.get(a.id) ?? null, temperatura: mapaT.get(a.id) ?? TEMPERATURA_PADRAO, mensagem_finalizacao: mapaF.get(a.id) ?? "" })) as unknown as typeof data;
  });

export const saveWhatsappAiAgent = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) => agentSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    if (!data.id) {
      const { count, error: erroTotal } = await chatDb.from("whatsapp_ai_agents").select("id", { count: "exact", head: true }).eq("user_id", context.userId);
      if (erroTotal && !tabelaAusente(erroTotal)) throw new Error("Não foi possível conferir o limite de assistentes. Tente novamente.");
      if ((count ?? 0) >= LIMITE_AGENTES) throw new Error(`Seu plano inclui ${LIMITE_AGENTES} agentes de IA. Edite ou exclua um dos atuais para criar outro.`);
    }
    const knowledge = promptUnificado({ knowledge: data.knowledge, assuntos: data.assuntos, quando_redirecionar: data.quandoRedirecionar });
    if (knowledge.length > 60000) throw new Error("O prompt reunido excede 60.000 caracteres. Reduza o conteúdo antes de salvar; nenhuma instrução foi removida.");
    const temp = await chatDb.from("whatsapp_ai_agents").select("temperatura").eq("user_id", context.userId).limit(1);
    if (temp.error && !/temperatura/.test(temp.error.message ?? "")) throw new Error("Não foi possível verificar a temperatura da IA. Tente novamente.");
    if (temp.error && data.temperatura !== TEMPERATURA_PADRAO) throw new Error("O ajuste de temperatura ainda precisa ser ativado no banco externo. Suas alterações não foram salvas.");
    const fin = data.mensagemFinalizacao === undefined ? null
      : await chatDb.from("whatsapp_ai_agents").select("mensagem_finalizacao").eq("user_id", context.userId).limit(1);
    if (fin?.error && !/mensagem_finalizacao/.test(fin.error.message ?? "")) throw new Error("Não foi possível verificar a mensagem de finalização. Tente novamente.");
    if (fin?.error && data.mensagemFinalizacao) throw new Error("A mensagem de finalização ainda precisa ser ativada no banco externo (docs/migrations/20261222_mensagem_finalizacao.sql). Suas alterações não foram salvas.");
    const legado = await chatDb.from("whatsapp_ai_agents").select("assuntos").eq("user_id", context.userId).limit(1);
    if (legado.error && !/assuntos/i.test(legado.error.message ?? "")) throw new Error("Não foi possível verificar as instruções do assistente. Tente novamente.");
    const record = {
      user_id: context.userId,
      name: data.name,
      provider: "gemini",
      area: data.area,
      mission: data.mission,
      tone: data.tone,
      emoji_usage: data.emojiUsage,
      language: data.language,
      response_length: data.responseLength,
      restrictions: data.restrictions,
      knowledge,
      ...(!temp.error ? { temperatura: data.temperatura } : {}),
      ...(fin && !fin.error ? { mensagem_finalizacao: data.mensagemFinalizacao } : {}),
      ...(!legado.error ? { assuntos: [] } : {}),
      capture_fields: data.captureFields,
      auto_atender: data.autoAtender,
      assinar_nome: data.assinarNome,
      quando_redirecionar: "",
    };
    const gravar = (r: Record<string, unknown>) =>
      data.id
        ? chatDb.from("whatsapp_ai_agents").update(r).eq("id", data.id).eq("user_id", context.userId)
        : chatDb.from("whatsapp_ai_agents").insert(r);
    const notif = { notificar_whatsapp: data.notificarWhatsapp, notificar_whatsapp_numeros: data.notificarWhatsappNumeros, notificar_email: data.notificarEmail, notificar_emails: data.notificarEmails };
    if (data.notificarWhatsapp && !data.notificarWhatsappNumeros.length) throw new Error("Informe ao menos um número para a notificação por WhatsApp.");
    if (data.notificarEmail && !data.notificarEmails.length) throw new Error("Informe ao menos um e-mail para a notificação.");
    let { error } = await gravar({ ...record, ...notif, retorno_ausencia: data.retornoAusencia, retorno_horas: data.retornoHoras });
    if (error && /assuntos/i.test(error.message ?? "")) throw new Error("Para usar os assuntos, rode no banco externo o SQL docs/migrations/20261111_assuntos_ia.sql.");
    if (error && /notificar_/i.test(error.message ?? "")) {
      if (data.notificarWhatsapp || data.notificarEmail) throw new Error("Para usar as notificações, rode no banco externo o SQL docs/migrations/20261110_notificacoes_atendimento.sql.");
      ({ error } = await gravar({ ...record, retorno_ausencia: data.retornoAusencia, retorno_horas: data.retornoHoras }));
    }
    if (error && /retorno_/i.test(error.message ?? "")) {
      if (data.retornoAusencia) throw new Error("Para usar o retorno após ausência, rode no banco externo o SQL docs/migrations/20261104_retorno_ausencia.sql.");
      ({ error } = await gravar(record));
    }
    if (error && /quando_redirecionar/i.test(error.message ?? "")) {
      const { quando_redirecionar: _q, ...semRegra } = record;
      void _q;
      ({ error } = await gravar(semRegra));
    }
    if (error && /assinar_nome/i.test(error.message ?? "")) {
      if (data.assinarNome) throw new Error("Para usar a assinatura, rode no banco externo o SQL docs/migrations/20261013_assinatura_ia.sql.");
      const { assinar_nome: _s, quando_redirecionar: _r, ...semAssinatura } = record;
      void _r;
      void _s;
      ({ error } = await gravar(semAssinatura));
    }
    if (error && /auto_atender/i.test(error.message ?? "")) {
      const { auto_atender: _a, ...semAuto } = record;
      void _a;
      ({ error } = await gravar(semAuto));
    }
    if (colunaAusente(error)) throw new Error(AVISO_COLUNAS);
    if (tabelaAusente(error)) throw new Error(AVISO_TABELAS);
    if (error) throw new Error(`Não foi possível salvar o assistente: ${error.message}`);
    if (data.reunioes || data.voz) {
      const alvo = data.id
        ? data.id
        : (await chatDb.from("whatsapp_ai_agents").select("id").eq("user_id", context.userId).eq("name", data.name).order("created_at", { ascending: false }).limit(1).maybeSingle<{ id: string }>()).data?.id;
      if (alvo && data.voz) await (await import("./agente-ligacao.server")).salvarVozDoAgente(context.userId, alvo, data.voz);
      if (alvo && data.reunioes) {
        const r = await chatDb.from("whatsapp_ai_agents").update({ reunioes: data.reunioes }).eq("id", alvo).eq("user_id", context.userId);
        if (r.error && data.reunioes.ativo) throw new Error("Para usar as reuniões automáticas, rode no banco externo o SQL docs/migrations/20261206_reunioes_ia.sql.");
      }
    }
    // Quem atende o telefone com este agente passa a usar a versão nova.
    if (data.id) await (await import("./receptivo.server")).atualizarRecepcao(context.userId, data.id);
    return { ok: true as const };
  });

export const deleteWhatsappAiAgent = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const [linha] = await (await import("./receptivo.server")).linhasDoAgente(context.userId, data.id);
    if (linha) throw new Error(`Este agente atende o número ${linha.telefone || linha.nome || "de uma linha"} na Recepcionista IA. Escolha outro agente lá antes de excluir este.`);
    const { error } = await chatDb
      .from("whatsapp_ai_agents")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(`Não foi possível excluir o assistente: ${error.message}`);
    return { ok: true as const };
  });

export const getGeminiCredentialStatus = createServerFn({ method: "GET" })
  .middleware([exigirPagina(["/chaves-api", "/assistentes"])])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await chatDb
      .from("whatsapp_ai_credentials")
      .select("gemini_api_key_last_four, updated_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error && !tabelaAusente(error)) throw new Error(`Não foi possível consultar a chave: ${error.message}`);
    return {
      configured: Boolean(data),
      lastFour: data?.gemini_api_key_last_four ?? null,
      updatedAt: data?.updated_at ?? null,
    };
  });

export const saveGeminiCredential = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/chaves-api")])
  .inputValidator((input: unknown) =>
    z.object({ apiKey: z.string().trim().min(20, "Informe uma chave Gemini válida.").max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const test = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": data.apiKey },
    });
    if (!test.ok) throw new Error("A chave Gemini não foi aceita. Confira a chave e tente novamente.");
    const { encryptApiKey } = await import("@/lib/whatsapp-ai.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb.from("whatsapp_ai_credentials").upsert({
      user_id: context.userId,
      gemini_api_key_ciphertext: await encryptApiKey(data.apiKey),
      gemini_api_key_last_four: data.apiKey.slice(-4),
    });
    if (tabelaAusente(error)) throw new Error(AVISO_TABELAS);
    if (error) throw new Error(`Não foi possível guardar a chave: ${error.message}`);
    return { ok: true as const };
  });

const colunaReservaAusente = (error: { code?: string | null; message?: string | null } | null) =>
  !!error && (error.code === "42703" || error.code === "PGRST204" || /openai_api_key/i.test(error.message ?? ""));

export const getOpenAiCredentialStatus = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/chaves-api")])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await chatDb
      .from("whatsapp_ai_credentials")
      .select("openai_api_key_last_four")
      .eq("user_id", context.userId)
      .maybeSingle<{ openai_api_key_last_four: string | null }>();
    // Coluna ainda não criada no banco externo: a reserva aparece como não configurada.
    if (error) return { configured: false };
    return { configured: Boolean(data?.openai_api_key_last_four) };
  });

export const saveOpenAiCredential = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/chaves-api")])
  .inputValidator((input: unknown) =>
    z.object({ apiKey: z.string().trim().min(20, "Informe uma chave do ChatGPT válida.").max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const test = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${data.apiKey}` } });
    if (!test.ok) throw new Error("A chave do ChatGPT não foi aceita. Confira a chave e tente novamente.");
    const { encryptApiKey } = await import("@/lib/whatsapp-ai.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: linhas, error } = await chatDb
      .from("whatsapp_ai_credentials")
      .update({ openai_api_key_ciphertext: await encryptApiKey(data.apiKey), openai_api_key_last_four: data.apiKey.slice(-4) })
      .eq("user_id", context.userId)
      .select("user_id");
    if (colunaReservaAusente(error)) throw new Error("A chave reserva ainda não está liberada no banco de dados. Aplique a atualização do ChatGPT e tente de novo.");
    if (tabelaAusente(error)) throw new Error(AVISO_TABELAS);
    if (error) throw new Error(`Não foi possível guardar a chave: ${error.message}`);
    if (!linhas?.length) throw new Error("Salve primeiro a chave do Google Gemini; o ChatGPT funciona como reserva dela.");
    return { ok: true as const };
  });

export const deleteGeminiCredential = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/chaves-api")])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb
      .from("whatsapp_ai_credentials")
      .delete()
      .eq("user_id", context.userId);
    if (error) throw new Error(`Não foi possível remover a chave: ${error.message}`);
    return { ok: true as const };
  });

export const bindWhatsappNumberAgent = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: unknown) =>
    z.object({ numberId: z.string().uuid(), agentId: z.string().uuid().nullable() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    if (data.agentId) {
      const { data: agent } = await chatDb
        .from("whatsapp_ai_agents")
        .select("id")
        .eq("id", data.agentId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (!agent) throw new Error("Assistente não encontrado.");
    }
    const { error } = await supabaseAdmin
      .from("whatsapp_numeros")
      .update({ whatsapp_ai_agent_id: data.agentId })
      .eq("id", data.numberId)
      .eq("user_id", context.userId);
    if (error) throw new Error(`Não foi possível vincular o assistente: ${error.message}`);
    return { ok: true as const };
  });

export const setWhatsappConversationTakeover = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: unknown) =>
    z.object({ conversationId: z.string().uuid(), manual: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: conversation } = await chatDb
      .from("whatsapp_conversas")
      .select("id")
      .eq("id", data.conversationId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!conversation) throw new Error("Conversa não encontrada.");
    const { error } = await chatDb.from("whatsapp_ai_conversation_controls").upsert({
      user_id: context.userId,
      conversation_id: data.conversationId,
      // O botão encerra transferência ou pausa anterior; desligada, a IA volta após 12h sem mensagens.
      ...controlePainel(data.manual),
    });
    if (error) throw new Error(`Não foi possível alterar o atendimento: ${error.message}`);
    return { ok: true as const };
  });
const AREA_LABEL: Record<string, string> = { suporte: "Suporte", vendas: "Vendas", educacao: "Educação" };

/** Encerra o atendimento: avisa o cliente quem atendeu e devolve a conversa à IA. */
export const endWhatsappConversation = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const ctx = context as typeof context & { memberName?: string | null; memberRole?: string | null };
    const { data: conversa } = await chatDb
      .from("whatsapp_conversas")
      .select("id, phone_number_id, contato_wa_id")
      .eq("id", data.conversationId)
      .eq("user_id", context.userId)
      .maybeSingle<{ id: string; phone_number_id: string; contato_wa_id: string }>();
    if (!conversa) throw new Error("Conversa não encontrada.");

    const { data: numero } = await chatDb
      .from("whatsapp_numeros")
      .select("waba_id, whatsapp_ai_agent_id")
      .eq("phone_number_id", conversa.phone_number_id)
      .eq("user_id", context.userId)
      .maybeSingle<{ waba_id: string; whatsapp_ai_agent_id: string | null }>();
    if (!numero) throw new Error("Número não está mais conectado.");

    const { data: controle } = await chatDb
      .from("whatsapp_ai_conversation_controls")
      .select("*")
      .eq("conversation_id", conversa.id)
      .eq("user_id", context.userId)
      .maybeSingle<{ manual_takeover: boolean; atendente_membro_id?: string | null }>();

    let atendente = ctx.memberName ?? "nossa equipe";
    let area = ctx.memberRole ?? "Atendimento";
    if (controle?.atendente_membro_id) {
      const { data: m } = await chatDb
        .from("equipe_membros" as never)
        .select("nome, funcao")
        .eq("id", controle.atendente_membro_id)
        .maybeSingle<{ nome: string; funcao: string }>();
      if (m) { atendente = m.nome; area = m.funcao; }
    }
    if (numero.whatsapp_ai_agent_id && !controle?.manual_takeover) {
      const { data: agente } = await chatDb
        .from("whatsapp_ai_agents")
        .select("name, area")
        .eq("id", numero.whatsapp_ai_agent_id)
        .maybeSingle<{ name: string; area: string }>();
      if (agente) {
        atendente = agente.name;
        area = AREA_LABEL[agente.area] ?? agente.area;
      }
    }
    const { carregarMensagemFinalizacao } = await import("./atendimento-humano.server");
    const configurada = await carregarMensagemFinalizacao(chatDb, context.userId, numero.whatsapp_ai_agent_id);
    const texto = configurada || `✅ Atendimento encerrado.\nVocê foi atendido(a) por ${atendente} — ${area}.\nObrigado pelo contato! Se precisar de algo, é só enviar uma nova mensagem.`;

    const { data: conta } = await chatDb
      .from("whatsapp_accounts")
      .select("access_token")
      .eq("user_id", context.userId)
      .eq("waba_id", numero.waba_id)
      .maybeSingle<{ access_token: string | null }>();
    if (!conta?.access_token) throw new Error("A autorização da Meta expirou. Conecte o WhatsApp novamente.");

    const res = await fetch(`https://graph.facebook.com/v26.0/${conversa.phone_number_id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${conta.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: conversa.contato_wa_id, type: "text", text: { body: texto } }),
    });
    const json = (await res.json()) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok) {
      const codigo = json.error?.code ? ` (código ${json.error.code})` : "";
      throw new Error(`${json.error?.message ?? "A Meta recusou a mensagem de encerramento."}${codigo}`);
    }

    const agora = new Date().toISOString();
    await chatDb.from("whatsapp_mensagens").insert({
      conversa_id: conversa.id,
      user_id: context.userId,
      wa_message_id: json.messages?.[0]?.id ?? null,
      direcao: "saida",
      tipo: "text",
      texto,
      status: "enviada",
      criado_em: agora,
    });
    await chatDb.from("whatsapp_conversas").update({ ultima_mensagem: texto, ultima_em: agora }).eq("id", conversa.id);
    // Próximo contato do cliente volta a ser atendido pela IA (ou pelo fluxo, que recomeça).
    const { devolverParaIa } = await import("./atendimento-humano.server");
    await devolverParaIa(chatDb, {
      userId: context.userId, conversaId: conversa.id, phoneNumberId: conversa.phone_number_id,
      contatoWaId: conversa.contato_wa_id, agentId: numero.whatsapp_ai_agent_id, token: conta.access_token,
    });
    return { ok: true as const };
  });


/** Dados capturados pela IA para o contato da conversa. */
export const obterDadosCapturados = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: unknown) => z.object({ conversationId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: row, error } = await chatDb
      .from("whatsapp_conversas")
      .select("dados_capturados")
      .eq("id", data.conversationId)
      .eq("user_id", context.userId)
      .maybeSingle<{ dados_capturados: Record<string, string> | null }>();
    if (colunaAusente(error)) return { dados: {} as Record<string, string>, aviso: AVISO_COLUNAS };
    if (error) throw new Error(`Não foi possível carregar os dados: ${error.message}`);
    return { dados: (row?.dados_capturados ?? {}) as Record<string, string>, aviso: null as string | null };
  });

export type Redirecionamento = { conversationId: string; nome: string; motivo: string; em: string; canal: "whatsapp" | "instagram"; igsid?: string };

/** Conversas que a IA passou para atendimento humano e ninguém respondeu ainda. */
export const listarRedirecionamentos = createServerFn({ method: "GET" })
  .middleware([exigirPagina(["/whatsapp", "/instagram-direct", "/facebook-messenger"])])
  .handler(async ({ context }): Promise<Redirecionamento[]> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { transferenciasPendentesDirect } = await import("./instagram-direct.server");
    const acesso = { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] };
    const direct: Redirecionamento[] = !podeAcessar("/instagram-direct", acesso) ? [] : (await transferenciasPendentesDirect(context.userId).catch(() => [])).map((t) => ({
      conversationId: `instagram:${t.igId}:${t.igsid}`, nome: t.nome, motivo: "Instagram Direct", em: t.em, canal: "instagram", igsid: t.igsid,
    }));
    if (!podeAcessar("/whatsapp", acesso)) return direct;
    const { data, error } = await chatDb
      .from("whatsapp_ai_conversation_controls")
      .select("conversation_id, redirecionado_em, redirecionado_motivo")
      .eq("user_id", context.userId)
      .eq("manual_takeover", true)
      .not("redirecionado_em", "is", null)
      .order("redirecionado_em", { ascending: false })
      .limit(100);
    if (error || !data?.length) return direct;
    const linhas = data as { conversation_id: string; redirecionado_em: string; redirecionado_motivo: string | null }[];
    const ids = linhas.map((l) => l.conversation_id);
    const [{ data: convs }, { data: saidas }] = await Promise.all([
      chatDb.from("whatsapp_conversas").select("id, contato_nome, contato_wa_id").in("id", ids).eq("user_id", context.userId),
      // Calculado no banco: a leitura direta para em 1.000 mensagens e mostrava como pendente quem já foi respondido.
      chatDb.rpc("ultimas_saidas_whatsapp", { p_user_id: context.userId, p_conversas: ids }),
    ]);
    const conv = new Map(((convs ?? []) as { id: string; contato_nome: string | null; contato_wa_id: string }[]).map((c) => [c.id, c]));
    const ultimaSaida = new Map<string, number>();
    for (const s of (saidas ?? []) as { conversa_id: string; criado_em: string }[]) {
      ultimaSaida.set(s.conversa_id, Date.parse(s.criado_em));
    }
    const whatsapp: Redirecionamento[] = linhas
      .filter((l) => conv.has(l.conversation_id))
      // Some da lista quando alguém responde depois do aviso de transferência.
      .filter((l) => (ultimaSaida.get(l.conversation_id) ?? 0) <= Date.parse(l.redirecionado_em) + 2000)
      .map((l) => {
        const c = conv.get(l.conversation_id)!;
        return {
          conversationId: l.conversation_id,
          nome: c.contato_nome || c.contato_wa_id,
          motivo: l.redirecionado_motivo ?? "",
          em: l.redirecionado_em,
          canal: "whatsapp",
        };
      });
    return [...whatsapp, ...direct].sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
  });

/** Melhorar ou gerar a inteligência do assistente com o Gemini do usuário. */
export const assistirPromptAgente = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) =>
    z.object({ modo: z.enum(["melhorar", "gerar"]), texto: z.string().trim().min(10, "Escreva um pouco mais antes.").max(60000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: cred } = await chatDb
      .from("whatsapp_ai_credentials")
      .select("gemini_api_key_ciphertext")
      .eq("user_id", context.userId)
      .maybeSingle<{ gemini_api_key_ciphertext: string | null }>();
    if (!cred?.gemini_api_key_ciphertext) throw new Error("Configure a chave do Gemini em Outros → API.");
    const { decryptApiKey, assistPrompt } = await import("./whatsapp-ai.server");
    return assistPrompt({ apiKey: await decryptApiKey(cred.gemini_api_key_ciphertext), modo: data.modo, texto: data.texto });
  });

export type CapturaContato = { id: string; nome: string | null; telefone: string; dados: Record<string, string>; atualizadoEm: string };

/** Contatos com dados capturados nas conversas dos números ligados ao assistente. */
export const listarCapturasAgente = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) => z.object({ agentId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<{ itens: CapturaContato[]; aviso: string | null }> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: nums } = await chatDb
      .from("whatsapp_numeros")
      .select("phone_number_id")
      .eq("user_id", context.userId)
      .eq("whatsapp_ai_agent_id", data.agentId);
    const ids = (nums ?? []).map((n: { phone_number_id: string }) => n.phone_number_id);
    if (!ids.length) return { itens: [], aviso: null };
    const { data: rows, error } = await chatDb
      .from("whatsapp_conversas")
      .select("id, contato_nome, contato_wa_id, dados_capturados, updated_at, ultima_em")
      .eq("user_id", context.userId)
      .in("phone_number_id", ids)
      .order("ultima_em", { ascending: false })
      .limit(1000);
    if (colunaAusente(error)) return { itens: [], aviso: AVISO_COLUNAS };
    if (error) throw new Error(`Não foi possível carregar as capturas: ${error.message}`);
    type Row = { id: string; contato_nome: string | null; contato_wa_id: string; dados_capturados: Record<string, string> | null; updated_at: string; ultima_em: string };
    const itens = ((rows ?? []) as Row[])
      .filter((r) => r.dados_capturados && Object.values(r.dados_capturados).some((v) => String(v ?? "").trim()))
      .map((r) => ({ id: r.id, nome: r.contato_nome, telefone: r.contato_wa_id, dados: r.dados_capturados ?? {}, atualizadoEm: r.updated_at ?? r.ultima_em }));
    return { itens, aviso: null };
  });

/** Divide o prompt em instruções gerais + assuntos com Gemini 3.1 Pro, usando a chave Gemini do dono. */
export const dividirPromptAgente = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) => z.object({ texto: z.string().trim().min(200, "O prompt é curto demais para dividir.").max(60000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: cred } = await chatDb
      .from("whatsapp_ai_credentials")
      .select("gemini_api_key_ciphertext")
      .eq("user_id", context.userId)
      .maybeSingle<{ gemini_api_key_ciphertext: string | null }>();
    if (!cred?.gemini_api_key_ciphertext) throw new Error("Configure a chave do Gemini em Integrações.");
    const { decryptApiKey, dividirPromptEmAssuntos } = await import("./whatsapp-ai.server");
    return dividirPromptEmAssuntos({ apiKey: await decryptApiKey(cred.gemini_api_key_ciphertext), texto: data.texto });
  });

/** Amostra da voz com os ajustes da tela, gravada com a chave do Gemini da conta. */
export const ouvirVoz = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/assistentes")])
  .inputValidator((input: unknown) => vozDoAgenteSchema.extend({ nome: z.string().trim().max(80).default(""), idioma: agentSchema.shape.language }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: cred } = await chatDb.from("whatsapp_ai_credentials").select("gemini_api_key_ciphertext").eq("user_id", context.userId).maybeSingle<{ gemini_api_key_ciphertext: string | null }>();
    if (!cred?.gemini_api_key_ciphertext) throw new Error("Para ouvir a voz, configure a chave do Gemini em Outros → Integrações.");
    const { decryptApiKey } = await import("./whatsapp-ai.server");
    const { gerarAmostra } = await import("./amostra-voz.server");
    const { nome, idioma, ...voz } = data;
    return { audio: await gerarAmostra(await decryptApiKey(cred.gemini_api_key_ciphertext), voz, nome, idioma) };
  });
