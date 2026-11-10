import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

/** Garante o modelo em todas as contas do dono e devolve o status geral. */
export const statusModeloNotificacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { garantirModeloNotificacao } = await import("./whatsapp-modelo-notificacao.server");
    const { data: contas } = await chatDb.from("whatsapp_accounts").select("waba_id, access_token").eq("user_id", context.userId);
    const lista = ((contas ?? []) as { waba_id: string; access_token: string | null }[]).filter((c) => c.access_token);
    if (!lista.length) return { status: "SEM_CONTA" as const };
    const st = await Promise.all(lista.map((c) => garantirModeloNotificacao(c.access_token!, c.waba_id)));
    if (st.includes("APPROVED")) return { status: "APPROVED" as const };
    if (st.includes("PENDING")) return { status: "PENDING" as const };
    if (st.includes("REJECTED")) return { status: "REJECTED" as const };
    return { status: "ERRO" as const };
  });
