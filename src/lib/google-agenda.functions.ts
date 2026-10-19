import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

export const urlConexaoGoogle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assinarState, REDIRECT_URI, SCOPES } = await import("./google-agenda.server");
    const q = new URLSearchParams({
      client_id: process.env["GOOGLE_OAUTH_CLIENT_ID"]!,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: SCOPES,
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state: await assinarState(context.userId),
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` };
  });

export const statusGoogle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await chatDb.from("google_calendar_conexoes").select("email_google").eq("user_id", context.userId).maybeSingle();
    if (error) return { conectado: false, email: null as string | null, aviso: "Rode o SQL docs/migrations/20261019_google_agenda.sql no banco externo." };
    return { conectado: !!data, email: (data?.email_google as string | null) ?? null, aviso: null as string | null };
  });

export const desconectarGoogle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data } = await chatDb.from("google_calendar_conexoes").select("refresh_token, access_token").eq("user_id", context.userId).maybeSingle();
    const tk = data?.refresh_token || data?.access_token;
    if (tk) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tk)}`, { method: "POST" }).catch(() => {});
    await chatDb.from("google_calendar_conexoes").delete().eq("user_id", context.userId);
    return { ok: true };
  });
