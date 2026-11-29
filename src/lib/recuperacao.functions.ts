import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

/** Avisos da verificação automática: falhas repetidas e total recuperado hoje. */
export const avisosRecuperacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const inicioDia = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    inicioDia.setHours(0, 0, 0, 0);
    const offset = Date.now() - new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })).getTime();
    const hojeIso = new Date(inicioDia.getTime() + offset).toISOString();

    const { data: alertas } = await chatDb
      .from("whatsapp_ai_runs")
      .select("inbound_message_id, conversation_id, updated_at")
      .eq("user_id", context.userId)
      .eq("status", "alerta_enviado")
      .gte("updated_at", desde)
      .limit(20);
    const ids = ((alertas ?? []) as { conversation_id: string }[]).map((a) => a.conversation_id);
    const { data: convs } = ids.length
      ? await chatDb.from("whatsapp_conversas").select("id, contato_nome, contato_wa_id").in("id", ids).eq("user_id", context.userId).gt("nao_lidas", 0)
      : { data: [] };
    const porId = new Map(((convs ?? []) as { id: string; contato_nome: string | null; contato_wa_id: string }[]).map((c) => [c.id, c]));

    const rec = await chatDb
      .from("whatsapp_ai_runs")
      .select("inbound_message_id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .gte("recuperada_em", hojeIso);

    return {
      recuperadasHoje: rec.error ? 0 : (rec.count ?? 0),
      falhas: ((alertas ?? []) as { inbound_message_id: string; conversation_id: string }[]).filter((a) => porId.has(a.conversation_id)).map((a) => {
        const c = porId.get(a.conversation_id);
        return { id: a.inbound_message_id, conversaId: a.conversation_id, nome: c?.contato_nome ?? "Cliente", telefone: c?.contato_wa_id ?? "" };
      }),
    };
  });
