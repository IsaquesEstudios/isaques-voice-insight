import { createFileRoute } from "@tanstack/react-router";

const voltar = (status: string) => new Response(null, { status: 302, headers: { Location: `/chaves-api?google=${status}` } });

export const Route = createFileRoute("/api/public/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || !state) return voltar("erro");
        const { verificarState, REDIRECT_URI } = await import("@/lib/google-agenda.server");
        const userId = await verificarState(state);
        if (!userId) return voltar("erro");

        const r = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: process.env["GOOGLE_OAUTH_CLIENT_ID"]!,
            client_secret: process.env["GOOGLE_OAUTH_CLIENT_SECRET"]!,
            redirect_uri: REDIRECT_URI,
            grant_type: "authorization_code",
          }),
        });
        if (!r.ok) { console.error("Google token falhou", r.status, await r.text()); return voltar("erro"); }
        const j = (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number; id_token?: string };
        let email: string | null = null;
        try { email = JSON.parse(atob(j.id_token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email ?? null; } catch { /* sem e-mail */ }

        const { chatDb } = await import("@/integrations/supabase/chat-db.server");
        const linha: Record<string, unknown> = {
          user_id: userId,
          email_google: email,
          access_token: j.access_token,
          expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (j.refresh_token) linha.refresh_token = j.refresh_token;
        const { error } = await chatDb.from("google_calendar_conexoes").upsert(linha, { onConflict: "user_id" });
        if (error) { console.error("Salvar conexão Google falhou", error.message); return voltar("erro"); }
        return voltar("ok");
      },
    },
  },
});
