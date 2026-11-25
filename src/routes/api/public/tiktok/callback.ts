import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/public/tiktok/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const parsed = z.object({ state: z.string().regex(/^[a-f0-9]{64}$/), code: z.string().min(1).max(2048).nullable(), error: z.string().max(200).nullable() }).safeParse({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), error: url.searchParams.get("error") });
        const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
        if (!parsed.success) return new Response("Autorização inválida. Feche esta janela e tente novamente no Omniasyn.", { status: 400, headers });
        const { chatDb } = await import("@/integrations/supabase/chat-db.server");
        const { data: session, error } = await chatDb.from("tiktok_oauth_sessoes").select("opener_origin").eq("state", parsed.data.state).gt("expira_em", new Date().toISOString()).maybeSingle<{ opener_origin: string }>();
        if (error || !session) return new Response("Autorização expirada. Feche esta janela e tente novamente no Omniasyn.", { status: 400, headers });
        const ok = !!parsed.data.code && !parsed.data.error;
        const payload = JSON.stringify({ type: "omniasyn-tiktok-oauth", state: parsed.data.state, code: ok ? parsed.data.code : null, success: ok }).replace(/</g, "\\u003c");
        const target = JSON.stringify(session.opener_origin).replace(/</g, "\\u003c");
        const { randomBytes } = await import("node:crypto");
        const nonce = randomBytes(16).toString("base64");
        return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Autorização TikTok — Omniasyn</title></head><body><p>${ok ? "Finalizando autorização no Omniasyn…" : "Autorização cancelada ou recusada pelo TikTok."}</p><script nonce="${nonce}">if(window.opener){window.opener.postMessage(${payload},${target});window.close();}</script></body></html>`, { headers: { ...headers, "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'` } });
      },
    },
  },
});