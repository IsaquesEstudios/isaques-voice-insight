import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey } from "./whatsapp-ai.server";
import { erroMarketing } from "./meta-marketing-regras";

export async function graphMarketing<T>(path: string, token: string, body?: Record<string, string>): Promise<T> {
  const r = await fetch(`https://graph.facebook.com/v26.0${path}`, { method: body ? "POST" : "GET", signal: AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) }, ...(body ? { body: new URLSearchParams(body) } : {}) }).catch(() => { throw new Error("Não foi possível alcançar a Meta. Tente novamente."); });
  const j = await r.json().catch(() => { throw new Error("A Meta retornou uma resposta inválida."); }) as T & { error?: { code?: number } };
  if (!r.ok || j.error) throw new Error(erroMarketing(j.error?.code, r.status));
  return j;
}
export async function tokenMarketing(userId: string) {
  const r = await chatDb.from("meta_marketing_conexoes").select("token_ciphertext").eq("user_id", userId).maybeSingle();
  if (r.error) throw new Error("O armazenamento de anúncios ainda precisa ser ativado no banco externo.");
  if (!r.data) throw new Error("Conecte sua conta de anúncios da Meta primeiro.");
  return decryptApiKey(String(r.data.token_ciphertext));
}
export type ContaMarketing = { id: string; name: string; currency: string; timezone_name: string };
export async function contaAutorizada(userId: string, contaId: string) {
  const token = await tokenMarketing(userId);
  // Confere a lista autorizada novamente antes de toda consulta ou alteração.
  let after: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r: { data: ContaMarketing[]; paging?: { cursors?: { after?: string }; next?: string } } = await graphMarketing(`/me/adaccounts?fields=id,name,currency,timezone_name&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`, token);
    const conta = r.data.find(c => c.id === contaId);
    if (conta) return { token, conta };
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  throw new Error("Esta conta de anúncios não foi encontrada entre as contas autorizadas. Reconecte ou escolha outra conta.");
}
