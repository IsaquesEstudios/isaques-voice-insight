import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey } from "@/lib/whatsapp-ai.server";

export async function obterCredencialInstagram(userId: string, referencia: { pageId: string; igId: string }) {
  const { data, error } = await chatDb.from("instagram_conexoes")
    .select("page_id, ig_id, username, token_ciphertext").eq("user_id", userId).eq("ig_id", referencia.igId).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a conexão salva do Instagram.");
  if (!data || data.page_id !== referencia.pageId || data.ig_id !== referencia.igId) {
    throw new Error("Esta conta do Instagram não está vinculada à sua conta. Conecte novamente.");
  }
  return { pageId: String(data.page_id), igId: String(data.ig_id), username: data.username ? String(data.username) : null, token: await decryptApiKey(String(data.token_ciphertext)) };
}