import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

/** Total de mensagens não lidas por número de WhatsApp. */
export const contarNaoLidasPorNumero = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, number>> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data } = await chatDb
      .from("whatsapp_conversas")
      .select("phone_number_id, nao_lidas")
      .eq("user_id", context.userId)
      .gt("nao_lidas", 0)
      .limit(5000);
    const out: Record<string, number> = {};
    for (const r of (data ?? []) as { phone_number_id: string; nao_lidas: number }[]) {
      out[r.phone_number_id] = (out[r.phone_number_id] ?? 0) + (r.nao_lidas ?? 0);
    }
    return out;
  });
