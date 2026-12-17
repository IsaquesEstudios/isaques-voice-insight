import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAcesso } from "./acesso-middleware";
import { podeAcessar } from "./equipe";
import { RETORNO_META_ADS, validarEstadoMarketing } from "./meta-marketing-regras";

const requireMarketing = createMiddleware({ type: "function" }).middleware([requireAcesso]).server(async ({ context, next }) => {
  if (!podeAcessar("/meta-metricas", { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] })) throw new Error("Você não tem acesso aos anúncios Meta.");
  return next();
});
const requireDonoMarketing = createMiddleware({ type: "function" }).middleware([requireMarketing]).server(async ({ context, next }) => {
  if (!context.isOwner) throw new Error("Somente o titular pode conectar ou alterar anúncios Meta.");
  return next();
});
const contaSchema = z.object({ contaId: z.string().regex(/^act_\d+$/).max(100) });

export const iniciarMarketing = createServerFn({ method: "POST" }).middleware([requireDonoMarketing]).handler(async ({ context }) => {
  const appId = process.env["META_APP_ID"], secret = process.env["META_APP_SECRET"];
  if (!appId || !secret) throw new Error("O aplicativo Meta não está configurado.");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const pronto = await chatDb.from("meta_marketing_conexoes").select("user_id").eq("user_id", context.userId).limit(1);
  if (pronto.error) throw new Error("Primeiro ative o armazenamento de anúncios no banco externo.");
  const { encryptApiKey } = await import("./whatsapp-ai.server");
  const state = await encryptApiKey(JSON.stringify({ userId: context.userId, expira: Date.now() + 10 * 60_000, redirectUri: RETORNO_META_ADS, nonce: crypto.randomUUID() }));
  const url = new URL("https://www.facebook.com/v26.0/dialog/oauth");
  url.search = new URLSearchParams({ client_id: appId, redirect_uri: RETORNO_META_ADS, state, response_type: "code", scope: "ads_read,ads_management,pages_show_list,pages_read_engagement", auth_type: "rerequest" }).toString();
  return { url: url.toString() };
});
export const concluirMarketing = createServerFn({ method: "POST" }).middleware([requireDonoMarketing]).inputValidator((i: unknown) => z.object({ code: z.string().min(1).max(10000), state: z.string().min(1).max(10000) }).parse(i)).handler(async ({ data, context }) => {
  const { decryptApiKey, encryptApiKey } = await import("./whatsapp-ai.server");
  let estado: { userId: string; expira: number; redirectUri: string };
  try { estado = z.object({ userId: z.string(), expira: z.number(), redirectUri: z.string() }).parse(JSON.parse(await decryptApiKey(data.state))); } catch { throw new Error("A autorização é inválida. Inicie a conexão novamente."); }
  validarEstadoMarketing(estado, context.userId);
  const appId = process.env["META_APP_ID"], secret = process.env["META_APP_SECRET"];
  if (!appId || !secret) throw new Error("O aplicativo Meta não está configurado.");
  const troca = await fetch("https://graph.facebook.com/v26.0/oauth/access_token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: appId, client_secret: secret, redirect_uri: RETORNO_META_ADS, code: data.code }), signal: AbortSignal.timeout(15000) });
  const j = await troca.json() as { access_token?: string };
  if (!troca.ok || !j.access_token) throw new Error("A Meta recusou a autorização. Confira a URL de retorno e inicie o login novamente.");
  const { graphMarketing } = await import("./meta-marketing.server");
  const permissoes = await graphMarketing<{ data: { permission: string; status: string }[] }>("/me/permissions", j.access_token);
  const grants = permissoes.data.filter(p => p.status === "granted").map(p => p.permission);
  if (!grants.includes("ads_read") && !grants.includes("ads_management")) throw new Error("Nenhuma permissão de anúncios foi autorizada pela Meta.");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const r = await chatDb.from("meta_marketing_conexoes").upsert({ user_id: context.userId, token_ciphertext: await encryptApiKey(j.access_token), permissoes: grants, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (r.error) throw new Error("Não foi possível salvar a conexão de anúncios no banco externo.");
  return { ok: true };
});
export const statusMarketing = createServerFn({ method: "GET" }).middleware([requireMarketing]).handler(async ({ context }) => {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const r = await chatDb.from("meta_marketing_conexoes").select("permissoes").eq("user_id", context.userId).maybeSingle();
  if (r.error) return { conectado: false, pronto: false, contas: [] as import("./meta-marketing.server").ContaMarketing[], parcial: false, gerenciar: false, titular: context.isOwner };
  if (!r.data) return { conectado: false, pronto: true, contas: [] as import("./meta-marketing.server").ContaMarketing[], parcial: false, gerenciar: false, titular: context.isOwner };
  const { tokenMarketing, graphMarketing } = await import("./meta-marketing.server");
  const token = await tokenMarketing(context.userId);
  const contas = await graphMarketing<{ data: import("./meta-marketing.server").ContaMarketing[]; paging?: { next?: string } }>("/me/adaccounts?fields=id,name,currency,timezone_name&limit=100", token);
  return { conectado: true, pronto: true, contas: contas.data, parcial: Boolean(contas.paging?.next), gerenciar: Array.isArray(r.data.permissoes) && r.data.permissoes.includes("ads_management"), titular: context.isOwner };
});
export const desconectarMarketing = createServerFn({ method: "POST" }).middleware([requireDonoMarketing]).handler(async ({ context }) => {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const r = await chatDb.from("meta_marketing_conexoes").delete().eq("user_id", context.userId);
  if (r.error) throw new Error("Não foi possível remover a conexão de anúncios.");
  return { ok: true };
});
export const consultarMarketing = createServerFn({ method: "POST" }).middleware([requireMarketing]).inputValidator((i: unknown) => contaSchema.extend({ pagina: z.enum(["metricas", "campanhas", "publicos"]) }).parse(i)).handler(async ({ data, context }) => {
  const { contaAutorizada, graphMarketing } = await import("./meta-marketing.server");
  const { conta, token } = await contaAutorizada(context.userId, data.contaId);
  const edge = data.pagina === "metricas" ? "insights?date_preset=last_30d&level=campaign&fields=campaign_id,campaign_name,spend,impressions,inline_link_clicks&limit=100" : data.pagina === "campanhas" ? "campaigns?fields=id,name,status,effective_status,objective,daily_budget,lifetime_budget&limit=100" : "customaudiences?fields=id,name,subtype,description&limit=100";
  const r = await graphMarketing<{ data: Record<string, string | number>[]; paging?: { next?: string } }>(`/${conta.id}/${edge}`, token);
  return { conta, linhas: r.data, parcial: Boolean(r.paging?.next) };
});
export const pausarMarketing = createServerFn({ method: "POST" }).middleware([requireDonoMarketing]).inputValidator((i: unknown) => contaSchema.extend({ campanhaId: z.string().regex(/^\d+$/).max(100), confirmado: z.literal(true) }).parse(i)).handler(async ({ data, context }) => {
  const { contaAutorizada, graphMarketing } = await import("./meta-marketing.server");
  const { token } = await contaAutorizada(context.userId, data.contaId);
  const campanha = await graphMarketing<{ account_id: string; status: string }>(`/${data.campanhaId}?fields=account_id,status`, token);
  if (`act_${campanha.account_id}` !== data.contaId) throw new Error("Esta campanha não pertence à conta selecionada.");
  if (campanha.status !== "PAUSED") await graphMarketing(`/${data.campanhaId}`, token, { status: "PAUSED" });
  const atual = await graphMarketing<{ status: string }>(`/${data.campanhaId}?fields=status`, token);
  if (atual.status !== "PAUSED") throw new Error("A Meta ainda não confirmou a pausa. Atualize a lista antes de tentar novamente.");
  return { ok: true };
});
