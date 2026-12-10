import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey } from "@/lib/whatsapp-ai.server";

export async function obterCredencialFacebook(userId: string, referencia: { pageId: string; fbId: string }) {
  const { data, error } = await chatDb.from("facebook_conexoes")
    .select("page_id, fb_id, username, token_ciphertext").eq("user_id", userId).eq("fb_id", referencia.fbId).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a conexão salva do Facebook.");
  if (!data || data.page_id !== referencia.pageId || data.fb_id !== referencia.fbId) {
    throw new Error("Esta conta do Facebook não está vinculada à sua conta. Conecte novamente.");
  }
  return { pageId: String(data.page_id), fbId: String(data.fb_id), username: data.username ? String(data.username) : null, token: await decryptApiKey(String(data.token_ciphertext)) };
}