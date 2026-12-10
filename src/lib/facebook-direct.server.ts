import { chatDb } from "@/integrations/supabase/chat-db.server";
import { obterCredencialFacebook } from "@/lib/facebook-conexao.server";
import { pausaDirectAtiva, type PerfilContatoInstagram as PerfilContatoFacebook } from "./instagram-direct-regras";
import { avisoFalhaDirect, classificarErroMeta, type FalhaDirect } from "./instagram-direct-erros";

const GRAPH = "https://graph.facebook.com/v26.0";
export class ErroMetaDirect extends Error {
  constructor(public readonly status: FalhaDirect) { super(avisoFalhaDirect(status) ?? "Falha no Messenger."); }
}
export async function graphDirect<T>(path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(`${GRAPH}${path}`, { signal: AbortSignal.timeout(15000), method: body ? "POST" : "GET", headers: {
    Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) }).catch(() => { throw new ErroMetaDirect("failed_network"); });
  const json = await r.json().catch(() => { throw new ErroMetaDirect("failed_meta"); }) as T & { error?: { code?: number; error_subcode?: number } };
  if (!r.ok || json.error) throw new ErroMetaDirect(classificarErroMeta(json.error?.code, json.error?.error_subcode, r.status));
  return json;
}

export async function assinarMensagensDirect(pageId: string, token: string) {
  await graphDirect(`/${pageId}/subscribed_apps`, token, { subscribed_fields: "messages,messaging_postbacks" });
}

export async function diagnosticoAssinaturaDirect(pageId: string, token: string) {
  const appId = process.env["META_APP_ID"], secret = process.env["META_APP_SECRET"];
  if (!appId || !secret) return "A integração de mensagens da Meta não está configurada.";
  const [pagina, app] = await Promise.all([
    graphDirect<{ data: { id: string; subscribed_fields?: string[] }[] }>(`/${pageId}/subscribed_apps`, token),
    graphDirect<{ data: { object: string; active?: boolean; callback_url?: string; fields?: { name: string }[] }[] }>(`/${appId}/subscriptions`, `${appId}|${secret}`),
  ]);
  if (!app.data.some((s) => s.object === "page" && s.active && s.callback_url?.endsWith("/api/public/webhooks/facebook") && s.fields?.some((f) => f.name === "messages"))) return "O recebimento automático do Messenger não está configurado na Meta. As mensagens podem aparecer na lista, mas não chegam à IA.";
  if (!pagina.data.some((s) => s.id === appId && s.subscribed_fields?.includes("messages"))) return "A conta não está inscrita para receber mensagens do Messenger. Reconecte em Configurações ou salve novamente o atendimento automático.";
  return null;
}

export async function lerConfiguracaoDirect(userId: string, fbId: string) {
  const r = await chatDb.from("facebook_conexoes").select("ia_automatica, ia_agent_id").eq("user_id", userId).eq("fb_id", fbId).maybeSingle();
  if (r.error) return { automatico: false, agentId: null as string | null, aviso: "A configuração de IA do Messenger ainda precisa ser habilitada no banco externo." };
  return { automatico: Boolean(r.data?.ia_automatica), agentId: r.data?.ia_agent_id ? String(r.data.ia_agent_id) : null, aviso: null };
}

export async function estadosDirect(userId: string, fbId: string, ids: string[]) {
  const config = await lerConfiguracaoDirect(userId, fbId);
  if (!ids.length) return { config, manuais: new Set<string>(), respostasIa: new Set<string>(), finalizadas: new Map<string, string>(), falhas: new Map<string, string>() };
  const [controles, runs] = await Promise.all([
    chatDb.from("facebook_direct_controles").select("psid, manual, updated_at").eq("user_id", userId).eq("fb_id", fbId).in("psid", ids).limit(100),
    chatDb.from("facebook_direct_ai_runs").select("psid, reply_id, status, created_at").eq("user_id", userId).eq("fb_id", fbId).in("psid", ids).order("created_at", { ascending: false }).limit(200),
  ]);
  if (controles.error || runs.error) throw new Error("Não foi possível consultar o estado dos atendimentos por IA do Messenger.");
  const finalizadas = new Map<string, string>();
  const falhas = new Map<string, string>(), vistos = new Set<string>();
  for (const run of runs.data ?? []) {
    const id = String(run.psid);
    if (!vistos.has(id)) { const recente = Date.now() - new Date(String(run.created_at)).getTime() < 24 * 60 * 60 * 1000; const aviso = recente ? avisoFalhaDirect(String(run.status)) : null; if (aviso) falhas.set(id, aviso); vistos.add(id); }
    if (run.status === "concluded" && !finalizadas.has(String(run.psid))) finalizadas.set(String(run.psid), String(run.created_at));
  }
  return { config, manuais: new Set<string>((controles.data ?? []).filter((c) => pausaDirectAtiva(c.manual, c.updated_at ? String(c.updated_at) : null)).map((c) => String(c.psid))),
    finalizadas, falhas, respostasIa: new Set<string>((runs.data ?? []).flatMap((r) => r.reply_id ? [String(r.reply_id)] : [])) };
}

export async function validarContatoDirect(userId: string, referencia: { pageId: string; fbId: string }, psid: string) {
  const cred = await obterCredencialFacebook(userId, referencia);
  // Não aceita um IGSID arbitrário: ele deve participar de uma conversa da conta vinculada.
  // O Facebook não aceita o filtro user_id; percorre as conversas da conta vinculada.
  const r = await graphDirect<{ data: { id: string; participants?: { data: { id: string }[] } }[] }>(
    `/${cred.pageId}/conversations?platform=messenger&fields=participants{id}&limit=100`, cred.token);
  if (!r.data.some((c) => c.participants?.data.some((p) => p.id === psid))) throw new Error("Este contato não pertence ao Direct da conta conectada.");
  return cred;
}

export async function perfilContatoDirect(userId: string, referencia: { pageId: string; fbId: string }, psid: string, _force: boolean): Promise<PerfilContatoFacebook> {
  const cred = await validarContatoDirect(userId, referencia, psid);
  const conversas = await graphDirect<{data: {participants?: {data: {id: string; name?: string}[]}}[]}>(`/${cred.pageId}/conversations?platform=messenger&fields=participants{id,name}&limit=100`, cred.token);
  const pessoa = conversas.data.flatMap((c) => c.participants?.data ?? []).find((p) => p.id === psid);
  return { status: "available", name: pessoa?.name ?? "Contato do Facebook", profile_pic: null };
}

/** Conversas do Messenger que a IA transferiu nas últimas 24h e que ainda aguardam um atendente. */
export async function transferenciasPendentesDirect(userId: string) {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const runs = await chatDb.from("facebook_direct_ai_runs").select("fb_id, psid, created_at").eq("user_id", userId).eq("status", "transferred")
    .gte("created_at", desde).order("created_at", { ascending: false }).limit(100);
  if (runs.error || !runs.data?.length) return [];
  const ids = [...new Set(runs.data.map((r) => String(r.psid)))];
  const [controles, perfis] = await Promise.all([
    chatDb.from("facebook_direct_controles").select("fb_id, psid, manual, updated_at").eq("user_id", userId).in("psid", ids).limit(200),
    chatDb.from("facebook_contact_profiles").select("fb_id, psid, dados").eq("user_id", userId).in("psid", ids).limit(200),
  ]);
  const chave = (l: { fb_id: unknown; psid: unknown }) => `${String(l.fb_id)}:${String(l.psid)}`;
  // Sai da lista quando a IA é reativada na conversa.
  const pausadas = new Set((controles.data ?? []).filter((c) => pausaDirectAtiva(c.manual, c.updated_at ? String(c.updated_at) : null)).map(chave));
  const nomes = new Map((perfis.data ?? []).map((p) => { const d = p.dados as { name?: string; username?: string } | null; return [chave(p), d?.name || (d?.username ? `@${d.username}` : "")] as const; }));
  const vistos = new Set<string>();
  return runs.data.flatMap((r) => {
    const k = chave(r);
    if (vistos.has(k) || !pausadas.has(k)) return [];
    vistos.add(k);
    return [{ fbId: String(r.fb_id), psid: String(r.psid), nome: nomes.get(k) || "Contato do Facebook", em: String(r.created_at) }];
  });
}
