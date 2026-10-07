import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

export type ResumoNaoLidas = {
  /** Conversas com mensagens pendentes, por número de WhatsApp. */
  porNumero: Record<string, number>;
  /** Total de conversas com mensagens pendentes. */
  totalConversas: number;
  /** Total de mensagens não lidas (usado para tocar o som de aviso). */
  totalMensagens: number;
  /** Momento da última mensagem recebida (usado para tocar o som). */
  ultimaEntrada: string | null;
  /** Conversa da última mensagem recebida. */
  ultimaEntradaConversa: string | null;
};

export const contarNaoLidasPorNumero = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ResumoNaoLidas> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data } = await chatDb
      .from("whatsapp_conversas")
      .select("phone_number_id, nao_lidas")
      .eq("user_id", context.userId)
      .gt("nao_lidas", 0)
      .limit(5000);
    const porNumero: Record<string, number> = {};
    let totalConversas = 0;
    let totalMensagens = 0;
    for (const r of (data ?? []) as { phone_number_id: string; nao_lidas: number }[]) {
      porNumero[r.phone_number_id] = (porNumero[r.phone_number_id] ?? 0) + 1;
      totalConversas += 1;
      totalMensagens += r.nao_lidas ?? 0;
    }
    const { data: ultima } = await chatDb
      .from("whatsapp_mensagens")
      .select("criado_em, conversa_id")
      .eq("user_id", context.userId)
      .eq("direcao", "entrada")
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle<{ criado_em: string; conversa_id: string }>();
    return { porNumero, totalConversas, totalMensagens, ultimaEntrada: ultima?.criado_em ?? null,
      ultimaEntradaConversa: ultima?.conversa_id ?? null,
    };
  });
