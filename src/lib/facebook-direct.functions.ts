import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireFacebook, requireFacebookStatus, requireFacebookConfig } from "./facebook-auth";

const conexao = z.object({ pageId: z.string().min(1).max(100), fbId: z.string().min(1).max(100) });
const contato = conexao.extend({ psid: z.string().min(1).max(100) });

export const configuracaoIaDirect = createServerFn({ method: "POST" })
  .middleware([requireFacebookStatus]).inputValidator((input: unknown) => conexao.parse(input))
  .handler(async ({ data, context }) => {
    const { obterCredencialFacebook } = await import("./facebook-conexao.server");
    const cred = await obterCredencialFacebook(context.userId, data);
    const { lerConfiguracaoDirect, diagnosticoAssinaturaDirect } = await import("./facebook-direct.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const [config, agentes, assinatura, chave] = await Promise.all([
      lerConfiguracaoDirect(context.userId, data.fbId),
      chatDb.from("whatsapp_ai_agents").select("id, name").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(100),
      diagnosticoAssinaturaDirect(cred.pageId, cred.token).catch((e: unknown) => e instanceof Error ? e.message : "Não foi possível verificar o recebimento de mensagens da Meta."),
      chatDb.from("whatsapp_ai_credentials").select("user_id").eq("user_id", context.userId).maybeSingle(),
    ]);
    const aviso = config.aviso ?? assinatura ?? (config.automatico && (!config.agentId || !agentes.data?.some((a) => String(a.id) === config.agentId) || !chave.data) ? "O assistente ou a chave de IA não está disponível. Confira Configurações e Chaves de API." : null);
    return { ...config, aviso, usuarioId: context.authUserId, agentes: (agentes.data ?? []).map((a) => ({ id: String(a.id), name: String(a.name) })) };
  });

export const salvarIaDirect = createServerFn({ method: "POST" })
  .middleware([requireFacebookConfig]).inputValidator((input: unknown) => conexao.extend({ automatico: z.boolean(), agentId: z.string().uuid().nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { obterCredencialFacebook } = await import("./facebook-conexao.server");
    const cred = await obterCredencialFacebook(context.userId, data);
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    if (data.automatico && !data.agentId) throw new Error("Selecione o assistente antes de ativar as respostas automáticas.");
    if (data.agentId) {
      const agente = await chatDb.from("whatsapp_ai_agents").select("id").eq("user_id", context.userId).eq("id", data.agentId).maybeSingle();
      if (!agente.data) throw new Error("Este assistente não pertence à sua conta.");
    }
    if (data.automatico) {
      const chave = await chatDb.from("whatsapp_ai_credentials").select("user_id").eq("user_id", context.userId).maybeSingle();
      if (!chave.data) throw new Error("Configure a chave de IA em Chaves de API antes de ativar o Direct.");
      const { assinarMensagensDirect } = await import("./facebook-direct.server");
      await assinarMensagensDirect(cred.pageId, cred.token);
    }
    const r = await chatDb.from("facebook_conexoes").update({ ia_automatica: data.automatico, ia_agent_id: data.agentId })
      .eq("user_id", context.userId).eq("fb_id", data.fbId).select("user_id").maybeSingle();
    if (r.error || !r.data) throw new Error("Não foi possível salvar. Habilite a configuração do Direct no banco externo.");
    return { ok: true };
  });

export const alternarIaContatoDirect = createServerFn({ method: "POST" })
  .middleware([requireFacebook]).inputValidator((input: unknown) => contato.extend({ manual: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const { validarContatoDirect } = await import("./facebook-direct.server");
    await validarContatoDirect(context.userId, data, data.psid);
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const r = await chatDb.from("facebook_direct_controles").upsert({ user_id: context.userId, fb_id: data.fbId,
      psid: data.psid, manual: data.manual, updated_at: new Date().toISOString() }, { onConflict: "user_id,fb_id,psid" });
    if (r.error) throw new Error("Não foi possível alterar o atendimento. Habilite o Direct no banco externo.");
    return { ok: true };
  });

/**
 * Ao excluir a conversa, o atendimento recomeça: IA religada e um horário de corte a partir do qual
 * a IA lê o histórico. Reuniões já marcadas na agenda não são tocadas.
 */
export const reiniciarAtendimentoDirect = createServerFn({ method: "POST" })
  .middleware([requireFacebook]).inputValidator((input: unknown) => contato.parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { validarContatoDirect } = await import("./facebook-direct.server");
    await validarContatoDirect(context.userId, data, data.psid);
    const chave = { user_id: context.userId, fb_id: data.fbId, psid: data.psid };
    const agora = new Date().toISOString();
    const corte = await chatDb.from("facebook_direct_controles").upsert({ ...chave, manual: false, reuniao_proposta: null,
      reuniao_proposta_em: null, historico_desde: agora, updated_at: agora }, { onConflict: "user_id,fb_id,psid" });
    if (corte.error) {
      // Banco externo ainda sem a coluna de corte: mantém ao menos a IA religada.
      console.error("facebook direct: horário de corte indisponível no banco externo");
      const r = await chatDb.from("facebook_direct_controles").delete().match(chave);
      if (r.error) throw new Error("Não foi possível religar a IA desta conversa.");
    }
    const baixa = await chatDb.from("facebook_direct_ai_runs").update({ status: "sent" }).match({ ...chave, status: "transferred" });
    if (baixa.error) console.error("facebook direct: não foi possível baixar a transferência pendente");
    return { ok: true, corte: !corte.error };
  });

/**
 * Encerra o atendimento: registra a conclusão, religa a IA para a próxima mensagem do contato
 * e avisa o cliente quem atendeu. Se a Meta recusar o aviso, o encerramento continua valendo.
 */
export const encerrarAtendimentoDirect = createServerFn({ method: "POST" })
  .middleware([requireFacebook]).inputValidator((input: unknown) => contato.parse(input))
  .handler(async ({ data, context }) => {
    const { validarContatoDirect, graphDirect } = await import("./facebook-direct.server");
    const cred = await validarContatoDirect(context.userId, data, data.psid);
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { atendenteEncerramento, mensagemEncerramento, pausaDirectAtiva } = await import("./instagram-direct-regras");
    const ctx = context as typeof context & { memberName?: string | null; memberRole?: string | null };
    const chave = { user_id: context.userId, fb_id: data.fbId, psid: data.psid };
    const [controle, conta] = await Promise.all([
      chatDb.from("facebook_direct_controles").select("manual, updated_at").match(chave).maybeSingle(),
      chatDb.from("facebook_conexoes").select("ia_automatica, ia_agent_id").eq("user_id", context.userId).eq("fb_id", data.fbId).maybeSingle(),
    ]);
    const iaAtendendo = Boolean(conta.data?.ia_automatica && conta.data.ia_agent_id && !pausaDirectAtiva(controle.data?.manual, controle.data?.updated_at ? String(controle.data.updated_at) : null));
    const agente = iaAtendendo
      ? (await chatDb.from("whatsapp_ai_agents").select("name, area").eq("user_id", context.userId).eq("id", String(conta.data?.ia_agent_id)).maybeSingle()).data
      : null;
    const quem = atendenteEncerramento({ iaAtendendo, agente: agente ? { name: String(agente.name ?? ""), area: String(agente.area ?? "") } : null,
      membro: { nome: ctx.memberName ?? null, funcao: ctx.memberRole ?? null } });

    const agora = new Date().toISOString();
    // A lista reconhece o atendimento finalizado por um registro "concluded" posterior à última mensagem do cliente.
    const registro = await chatDb.from("facebook_direct_ai_runs").insert({ ...chave, message_id: `encerramento:${data.psid}:${Date.now()}`, status: "concluded" });
    if (registro.error) throw new Error("Não foi possível encerrar o atendimento. Tente novamente.");
    const baixa = await chatDb.from("facebook_direct_ai_runs").update({ status: "sent" }).match({ ...chave, status: "transferred" });
    if (baixa.error) console.error("facebook direct: não foi possível baixar a transferência pendente");
    // Próximo contato do cliente volta a ser atendido pela IA, sem proposta de reunião pendente.
    const religar = await chatDb.from("facebook_direct_controles").upsert({ ...chave, manual: false, reuniao_proposta: null,
      reuniao_proposta_em: null, updated_at: agora }, { onConflict: "user_id,fb_id,psid" });
    if (religar.error) {
      const simples = await chatDb.from("facebook_direct_controles").upsert({ ...chave, manual: false, updated_at: agora }, { onConflict: "user_id,fb_id,psid" });
      if (simples.error) console.error("facebook direct: não foi possível religar a IA após o encerramento");
    }

    let avisado = true;
    try {
      await graphDirect(`/${cred.pageId}/messages`, cred.token, { recipient: { id: data.psid }, messaging_type: "RESPONSE",
        message: { text: mensagemEncerramento(quem.nome, quem.area) } });
    } catch { avisado = false; console.error("facebook direct: aviso de encerramento recusado pela Meta"); }
    return { ok: true as const, avisado };
  });

export const perfilContatoFacebook = createServerFn({ method: "POST" })
  .middleware([requireFacebook]).inputValidator((input: unknown) => contato.extend({ force_refresh: z.boolean().default(false) }).parse(input))
  .handler(async ({ data, context }) => {
    const { perfilContatoDirect } = await import("./facebook-direct.server");
    return perfilContatoDirect(context.userId, data, data.psid, data.force_refresh);
  });
export const listarFilaFacebook = createServerFn({ method: "GET" }).middleware([requireFacebook]).handler(async ({ context }) => {
  const { transferenciasPendentesDirect } = await import("./facebook-direct.server");
  return (await transferenciasPendentesDirect(context.userId)).map((t) => ({ canal: "facebook" as const, conversationId: `facebook:${t.fbId}:${t.psid}`, nome: t.nome, em: t.em, motivo: "Atendimento transferido pela IA", fbId: t.fbId, psid: t.psid }));
});
