// Helpers do Google Agenda (somente servidor).
const enc = new TextEncoder();
export const REDIRECT_URI = "https://app.omniasyn.com/api/public/google/callback";
export const SCOPES = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly openid email";

async function hmac(texto: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(process.env["GOOGLE_OAUTH_CLIENT_SECRET"]!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(texto)));
  return btoa(String.fromCharCode(...sig)).replace(/[+/=]/g, (c) => (c === "+" ? "-" : c === "/" ? "_" : ""));
}
export async function assinarState(userId: string) {
  const corpo = `${userId}.${Date.now() + 10 * 60_000}`;
  return `${corpo}.${await hmac(corpo)}`;
}
export async function verificarState(state: string) {
  const [userId, exp, sig] = state.split(".");
  if (!userId || !exp || !sig || Number(exp) < Date.now()) return null;
  return (await hmac(`${userId}.${exp}`)) === sig ? userId : null;
}

async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}

/** Devolve um access token válido (renova se preciso) ou null se não conectado. */
export async function tokenGoogle(userId: string): Promise<{ token: string; calendarId: string } | null> {
  const chatDb = await db();
  const { data } = await chatDb.from("google_calendar_conexoes").select("*").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  if (new Date(data.expires_at).getTime() > Date.now() + 60_000) return { token: data.access_token, calendarId: data.calendar_id };
  if (!data.refresh_token) return null;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env["GOOGLE_OAUTH_CLIENT_ID"]!,
      client_secret: process.env["GOOGLE_OAUTH_CLIENT_SECRET"]!,
      refresh_token: data.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!r.ok) { console.error("Google refresh falhou", r.status, await r.text()); return null; }
  const j = (await r.json()) as { access_token: string; expires_in: number };
  await chatDb.from("google_calendar_conexoes").update({
    access_token: j.access_token,
    expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("user_id", userId);
  return { token: j.access_token, calendarId: data.calendar_id };
}

export type EventoGoogle = { id: string; titulo: string; descricao: string | null; inicio: string; fim: string };

export async function listarGoogle(userId: string, de: string, ate: string): Promise<EventoGoogle[]> {
  const t = await tokenGoogle(userId);
  if (!t) return [];
  const q = new URLSearchParams({ timeMin: de, timeMax: ate, singleEvents: "true", orderBy: "startTime", maxResults: "500" });
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(t.calendarId)}/events?${q}`, { headers: { Authorization: `Bearer ${t.token}` } });
  if (!r.ok) { console.error("Google listar falhou", r.status, await r.text()); return []; }
  const j = (await r.json()) as { items?: Array<{ id: string; summary?: string; description?: string; status?: string; start: { dateTime?: string; date?: string }; end: { dateTime?: string; date?: string } }> };
  return (j.items ?? []).filter((e) => e.status !== "cancelled").map((e) => ({
    id: e.id,
    titulo: e.summary || "(sem título)",
    descricao: e.description ?? null,
    // Dia inteiro: usa meio-dia local de SP para não trocar de data; fim é exclusivo no Google.
    inicio: e.start.dateTime ?? `${e.start.date}T12:00:00-03:00`,
    fim: e.end.dateTime ?? `${e.end.date}T11:59:00-03:00`,
  }));
}

export async function criarGoogle(userId: string, ev: { titulo: string; descricao: string | null; inicio: string; fim: string }) {
  const t = await tokenGoogle(userId);
  if (!t) throw new Error("Não foi possível acessar o Google Agenda. Reconecte sua conta do Google.");
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(t.calendarId)}/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ summary: ev.titulo, description: ev.descricao ?? undefined, start: { dateTime: ev.inicio }, end: { dateTime: ev.fim } }),
  });
  if (!r.ok) {
    console.error("Google criar falhou", r.status, await r.text());
    throw new Error("O Google Agenda recusou o evento e ele não foi salvo. Confira a permissão de agenda da sua conta do Google e tente novamente.");
  }
}
