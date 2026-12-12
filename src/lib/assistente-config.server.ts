import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarTemperatura } from "./assistente-config";

/** Coluna ausente não pode interromper o atendimento existente. */
export async function carregarTemperatura(db: SupabaseClient, userId: string, agentId: string) {
  const { data, error } = await db.from("whatsapp_ai_agents").select("temperatura")
    .eq("user_id", userId).eq("id", agentId).maybeSingle<{ temperatura: number | null }>();
  return normalizarTemperatura(error ? null : data?.temperatura);
}