import { chatDb } from "@/integrations/supabase/chat-db.server";
import { obterCredencialInstagram } from "@/lib/instagram-conexao.server";
import { cachePerfilValido, pausaDirectAtiva, type PerfilContatoInstagram } from "./instagram-direct-regras";
import { avisoFalhaDirect, classificarErroMeta, type FalhaDirect } from "./instagram-direct-erros";

const GRAPH = "https://graph.facebook.com/v26.0";
export class ErroMetaDirect extends Error {
  constructor(public readonly status: FalhaDirect) { super(avisoFalhaDirect(status) ?? "Falha no Direct."); }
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
  if (!app.data.some((s) => s.object === "instagram" && s.active && s.callback_url?.endsWith("/api/public/webhooks/instagram") && s.fields?.some((f) => f.name === "messages"))) return "O recebimento automático do Direct não está configurado na Meta. As mensagens podem aparecer na lista, mas não chegam à IA.";
  if (!pagina.data.some((s) => s.id === appId && s.subscribed_fields?.includes("messages"))) return "A conta não está inscrita para receber mensagens do Direct. Reconecte em Configurações ou salve novamente o atendimento automático.";
  return null;
}

export async function lerConfiguracaoDirect(userId: string, igId: string) {
  const r = await chatDb.from("instagram_conexoes").select("ia_automatica, ia_agent_id").eq("user_id", userId).eq("ig_id", igId).maybeSingle();
  if (r.error) return { automatico: false, agentId: null as string | null, aviso: "A configuração de IA do Direct ainda precisa ser habilitada no banco externo." };
  return { automatico: Boolean(r.data?.ia_automatica), agentId: r.data?.ia_agent_id ? String(r.data.ia_agent_id) : null, aviso: null };
}

export async function estadosDirect(userId: string, igId: string, ids: string[]) {
  const config = await lerConfiguracaoDirect(userId, igId);
  if (!ids.length) return { config, manuais: new Set<string>(), respostasIa: new Set<string>(), finalizadas: new Map<string, string>(), falhas: new Map<string, string>() };
  const [controles, runs] = await Promise.all([
    chatDb.from("instagram_direct_controles").select("igsid, manual, updated_at").eq("user_id", userId).eq("ig_id", igId).in("igsid", ids).limit(100),
    chatDb.from("instagram_direct_ai_runs").select("igsid, reply_id, status, created_at").eq("user_id", userId).eq("ig_id", igId).in("igsid", ids).order("created_at", { ascending: false }).limit(200),
  ]);
  if (controles.error || runs.error) throw new Error("Não foi possível consultar o estado dos atendimentos por IA do Direct.");
  const finalizadas = new Map<string, string>();
  const falhas = new Map<string, string>(), vistos = new Set<string>();
  for (const run of runs.data ?? []) {
    const id = String(run.igsid);
    if (!vistos.has(id)) { const recente = Date.now() - new Date(String(run.created_at)).getTime() < 24 * 60 * 60 * 1000; const aviso = recente ? avisoFalhaDirect(String(run.status)) : null; if (aviso) falhas.set(id, aviso); vistos.add(id); }
    if (run.status === "concluded" && !finalizadas.has(String(run.igsid))) finalizadas.set(String(run.igsid), String(run.created_at));
  }
  return { config, manuais: new Set<string>((controles.data ?? []).filter((c) => pausaDirectAtiva(c.manual, c.updated_at ? String(c.updated_at) : null)).map((c) => String(c.igsid))),
    finalizadas, falhas, respostasIa: new Set<string>((runs.data ?? []).flatMap((r) => r.reply_id ? [String(r.reply_id)] : [])) };
}

export async function validarContatoDirect(userId: string, referencia: { pageId: string; igId: string }, igsid: string) {
  const cred = await obterCredencialInstagram(userId, referencia);
  // Não aceita um IGSID arbitrário: ele deve participar de uma conversa da conta vinculada.
  // O Instagram não aceita o filtro user_id; percorre as conversas da conta vinculada.
  const r = await graphDirect<{ data: { id: string; participants?: { data: { id: string }[] } }[] }>(
    `/${cred.pageId}/conversations?platform=instagram&fields=participants{id}&limit=100`, cred.token);
  if (!r.data.some((c) => c.participants?.data.some((p) => p.id === igsid))) throw new Error("Este contato não pertence ao Direct da conta conectada.");
  return cred;
}

async function avatarAssinado(path: string | null) {
  if (!path) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.storage.from("instagram-avatars").createSignedUrl(path, 3600);
  if (!r.data?.signedUrl) return null;
  const base = import.meta.env.VITE_SUPABASE_URL;
  if (!base) return r.data.signedUrl;
  const url = new URL(r.data.signedUrl);
  return `${base}${url.pathname}${url.search}`;
}

export async function perfilContatoDirect(userId: string, referencia: { pageId: string; igId: string }, igsid: string, force: boolean): Promise<PerfilContatoInstagram> {
  const cred = await validarContatoDirect(userId, referencia, igsid);
  const cache = await chatDb.from("instagram_contact_profiles").select("dados, avatar_path, updated_at")
    .eq("user_id", userId).eq("ig_id", referencia.igId).eq("igsid", igsid).maybeSingle();
  const dadosCache = cache.data?.dados as (PerfilContatoInstagram & { resumo_version?: number }) | undefined;
  if (!force && cache.data && dadosCache?.resumo_version === 1 && cachePerfilValido(String(cache.data.updated_at))) {
    return { ...(cache.data.dados as PerfilContatoInstagram), profile_pic: await avatarAssinado(cache.data.avatar_path ? String(cache.data.avatar_path) : null) };
  }
  // Campos básicos suportados pelo IGSID; os opcionais são consultados um a um com fallback.
  let basico = await graphDirect<PerfilContatoInstagram>(`/${igsid}?fields=name,username,profile_pic`, cred.token);
  const campos = ["is_user_follow_business", "is_business_follow_user", "follower_count", "is_verified_user"] as const;
  const extras = await Promise.all(campos.map(async (campo) => {
    try { return await graphDirect<Partial<PerfilContatoInstagram>>(`/${igsid}?fields=${campo}`, cred.token); }
    catch { return {}; }
  }));
  basico = Object.assign(basico, ...extras);
  let perfil: PerfilContatoInstagram = { ...basico, status: "available" };
  if (basico.username && /^[a-zA-Z0-9._]+$/.test(basico.username)) {
    try {
      const r = await graphDirect<{ business_discovery?: { followers_count?: number; follows_count?: number; media_count?: number; biography?: string; website?: string } }>(
        `/${cred.igId}?fields=business_discovery.username(${basico.username}){followers_count,follows_count,media_count,biography,website}`, cred.token);
      const d = r.business_discovery;
      if (d) {
        perfil = { ...perfil, is_professional: true,
          ...(d.followers_count != null ? { follower_count: d.followers_count } : {}),
          ...(d.follows_count != null ? { follows_count: d.follows_count } : {}),
          ...(d.media_count != null ? { media_count: d.media_count } : {}),
          ...(d.biography ? { biography: d.biography } : {}),
          ...(d.website ? { website: d.website } : {}) };
      }
    } catch { /* Business Discovery não está disponível para todas as contas. */ }
  }
  let avatarPath: string | null = null;
  if (basico.profile_pic) {
    try {
      const url = new URL(basico.profile_pic);
      if (url.protocol === "https:" && [".fbcdn.net", ".cdninstagram.com", ".fbsbx.com"].some((h) => url.hostname.endsWith(h))) {
        const r = await fetch(url, { redirect: "manual" });
        const tipo = r.headers.get("content-type")?.split(";")[0] ?? "";
        if (r.ok && ["image/jpeg", "image/png", "image/webp"].includes(tipo)) {
          const bytes = await r.arrayBuffer();
          if (bytes.byteLength <= 5 * 1024 * 1024) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const path = `${userId}/${cred.igId}/${igsid}.${tipo === "image/jpeg" ? "jpg" : tipo === "image/png" ? "png" : "webp"}`;
            const upload = await supabaseAdmin.storage.from("instagram-avatars").upload(path, bytes, { contentType: tipo, upsert: true });
            if (!upload.error) avatarPath = path;
          }
        }
      }
    } catch { /* Ausência de foto não impede a consulta do perfil. */ }
  }
  const semFoto = { ...perfil, profile_pic: null };
  await chatDb.from("instagram_contact_profiles").upsert({ user_id: userId, ig_id: cred.igId, igsid,
    dados: { ...semFoto, resumo_version: 1 }, avatar_path: avatarPath, updated_at: new Date().toISOString() }, { onConflict: "user_id,ig_id,igsid" });
  // A indisponibilidade do cache não impede mostrar a consulta autorizada pela Meta.
  // Sem cópia interna, usa a foto entregue pela Meta.
  return { ...semFoto, profile_pic: (await avatarAssinado(avatarPath)) ?? basico.profile_pic ?? null };
}

/** Conversas do Direct que a IA transferiu nas últimas 24h e que ainda aguardam um atendente. */
export async function transferenciasPendentesDirect(userId: string) {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const runs = await chatDb.from("instagram_direct_ai_runs").select("ig_id, igsid, created_at").eq("user_id", userId).eq("status", "transferred")
    .gte("created_at", desde).order("created_at", { ascending: false }).limit(100);
  if (runs.error || !runs.data?.length) return [];
  const ids = [...new Set(runs.data.map((r) => String(r.igsid)))];
  const [controles, perfis] = await Promise.all([
    chatDb.from("instagram_direct_controles").select("ig_id, igsid, manual").eq("user_id", userId).in("igsid", ids).limit(200),
    chatDb.from("instagram_contact_profiles").select("ig_id, igsid, dados").eq("user_id", userId).in("igsid", ids).limit(200),
  ]);
  const chave = (l: { ig_id: unknown; igsid: unknown }) => `${String(l.ig_id)}:${String(l.igsid)}`;
  // Sai da lista quando a IA é reativada na conversa.
  const pausadas = new Set((controles.data ?? []).filter((c) => c.manual).map(chave));
  const nomes = new Map((perfis.data ?? []).map((p) => { const d = p.dados as { name?: string; username?: string } | null; return [chave(p), d?.name || (d?.username ? `@${d.username}` : "")] as const; }));
  const vistos = new Set<string>();
  return runs.data.flatMap((r) => {
    const k = chave(r);
    if (vistos.has(k) || !pausadas.has(k)) return [];
    vistos.add(k);
    return [{ igId: String(r.ig_id), igsid: String(r.igsid), nome: nomes.get(k) || "Contato do Instagram", em: String(r.created_at) }];
  });
}
