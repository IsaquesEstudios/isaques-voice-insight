import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { origemTikTokPermitida, validarEscoposTikTok } from "./tiktok-oauth";

export const iniciarTikTok = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ scopes: z.array(z.string().max(80)).min(1).max(8), origin: z.string().url().max(300) }).parse(input))
  .handler(async ({ data, context }) => {
    const clientKey = process.env["TIKTOK_CLIENT_KEY"];
    const clientSecret = process.env["TIKTOK_CLIENT_SECRET"];
    const encryptionKey = process.env["TIKTOK_ENCRYPTION_KEY"];
    const redirectUri = process.env["TIKTOK_REDIRECT_URI"] || "https://app.omniasyn.com/api/public/tiktok/callback";
    if (!clientKey || !clientSecret || !encryptionKey) throw new Error("As credenciais do aplicativo TikTok ainda não foram configuradas.");
    if (!origemTikTokPermitida(data.origin, redirectUri)) throw new Error("Este endereço não está autorizado a iniciar o login do TikTok.");
    const requestedScopes = validarEscoposTikTok(data.scopes);
    const { randomBytes } = await import("node:crypto");
    const state = randomBytes(32).toString("hex");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: existing } = await chatDb.from("tiktok_conexoes").select("scopes").eq("user_id", context.userId).maybeSingle<{ scopes: string[] }>();
    const scopes = validarEscoposTikTok([...requestedScopes, ...(existing?.scopes ?? [])]);
    await chatDb.from("tiktok_oauth_sessoes").delete().eq("user_id", context.userId).lt("expira_em", new Date().toISOString());
    const { error } = await chatDb.from("tiktok_oauth_sessoes").insert({ state, user_id: context.userId, opener_origin: data.origin, redirect_uri: redirectUri, scopes, expira_em: new Date(Date.now() + 10 * 60 * 1000).toISOString() });
    if (error) throw new Error("O armazenamento do TikTok ainda não está pronto no banco externo.");
    const params = new URLSearchParams({ client_key: clientKey, redirect_uri: redirectUri, scope: scopes.join(","), response_type: "code", state, disable_auto_auth: "1" });
    return { url: `https://www.tiktok.com/v2/auth/authorize/?${params}`, state, callbackOrigin: new URL(redirectUri).origin };
  });

export const concluirTikTok = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ state: z.string().regex(/^[a-f0-9]{64}$/), code: z.string().min(1).max(2048) }).parse(input))
  .handler(async ({ data, context }) => {
    const clientKey = process.env["TIKTOK_CLIENT_KEY"];
    const clientSecret = process.env["TIKTOK_CLIENT_SECRET"];
    const encryptionKey = process.env["TIKTOK_ENCRYPTION_KEY"];
    if (!clientKey || !clientSecret || !encryptionKey) throw new Error("Credenciais TikTok não configuradas.");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    // Consumo atômico: o mesmo state não autoriza outra gravação nem outra conta.
    const { data: session, error } = await chatDb.from("tiktok_oauth_sessoes").delete().eq("state", data.state).eq("user_id", context.userId).gt("expira_em", new Date().toISOString()).select("redirect_uri").maybeSingle<{ redirect_uri: string }>();
    if (error || !session) throw new Error("A autorização expirou ou já foi utilizada. Conecte novamente.");
    const { trocarCodigoTikTok, cifrarTikTok, nomePerfilTikTok, ErroAutorizacaoTikTok } = await import("./tiktok.server");
    const token = await trocarCodigoTikTok({ clientKey, clientSecret, code: data.code, redirectUri: session.redirect_uri }).catch((cause: unknown) => {
      if (cause instanceof ErroAutorizacaoTikTok) return { error: cause.message };
      throw cause;
    });
    // Erros recuperáveis são dados: a publicação não deve ocultar o motivo seguro do provedor.
    if ("error" in token) return { ok: false, error: token.error } as const;
    const displayName = await nomePerfilTikTok(token.access_token);
    const now = Date.now();
    const { error: saveError } = await chatDb.from("tiktok_conexoes").upsert({
      user_id: context.userId, open_id: token.open_id, display_name: displayName,
      tokens_ciphertext: cifrarTikTok(JSON.stringify({ access_token: token.access_token, refresh_token: token.refresh_token }), encryptionKey),
      scopes: token.scope.split(",").map((scope) => scope.trim()).filter(Boolean),
      expires_at: new Date(now + token.expires_in * 1000).toISOString(),
      refresh_expires_at: new Date(now + token.refresh_expires_in * 1000).toISOString(), updated_at: new Date(now).toISOString(),
    }, { onConflict: "user_id" });
    if (saveError) throw new Error("TikTok autorizou, mas a conexão não pôde ser salva. Tente novamente.");
    return { ok: true } as const;
  });

export const statusTikTok = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const configured = Boolean(process.env["TIKTOK_CLIENT_KEY"] && process.env["TIKTOK_CLIENT_SECRET"] && process.env["TIKTOK_ENCRYPTION_KEY"]);
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await chatDb.from("tiktok_conexoes").select("display_name, scopes, expires_at").eq("user_id", context.userId).maybeSingle<{ display_name: string; scopes: string[]; expires_at: string }>();
    return { configured, storageReady: !error, connected: !!data, displayName: data?.display_name ?? null, scopes: data?.scopes ?? [], expired: !!data && Date.parse(data.expires_at) <= Date.now() };
  });

export const desconectarTikTok = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const clientKey = process.env["TIKTOK_CLIENT_KEY"];
    const clientSecret = process.env["TIKTOK_CLIENT_SECRET"];
    const encryptionKey = process.env["TIKTOK_ENCRYPTION_KEY"];
    if (!clientKey || !clientSecret || !encryptionKey) throw new Error("Credenciais TikTok não configuradas.");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error: readError } = await chatDb.from("tiktok_conexoes").select("tokens_ciphertext").eq("user_id", context.userId).maybeSingle<{ tokens_ciphertext: string }>();
    if (readError) throw new Error("Não foi possível consultar a conexão TikTok.");
    if (data) {
      const { decifrarTikTok } = await import("./tiktok.server");
      const token = z.object({ access_token: z.string() }).parse(JSON.parse(decifrarTikTok(data.tokens_ciphertext, encryptionKey)));
      const response = await fetch("https://open.tiktokapis.com/v2/oauth/revoke/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, token: token.access_token }) });
      if (!response.ok) throw new Error(`TikTok não confirmou a revogação (HTTP ${response.status}).`);
      const result = await response.json() as { error?: string };
      if (result.error) throw new Error("TikTok recusou a revogação; a conexão foi preservada.");
    }
    const { error } = await chatDb.from("tiktok_conexoes").delete().eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível remover a conexão TikTok.");
    return { ok: true };
  });