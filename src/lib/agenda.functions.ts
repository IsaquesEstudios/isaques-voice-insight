import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

export type EventoAgenda = {
  id: string;
  titulo: string;
  descricao: string | null;
  inicio: string;
  fim: string;
  contato: string | null;
  origem: string;
  visto: boolean;
};

const AVISO_SQL =
  "A agenda ainda não existe no banco externo. Rode o SQL docs/migrations/20261019_agenda.sql.";
const campos = "id, titulo, descricao, inicio, fim, contato, origem, visto";

function tabelaAusente(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205" || error?.code === "42P01" || /schema cache|does not exist/i.test(error?.message ?? "");
}
async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}
const txt = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const data = (v: unknown) => {
  const d = typeof v === "string" ? new Date(v) : null;
  if (!d || isNaN(d.getTime())) throw new Error("Data inválida.");
  return d.toISOString();
};

export const listarEventos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { de: string; ate: string }) => ({ de: data(i?.de), ate: data(i?.ate) }))
  .handler(async ({ data: f, context }) => {
    const chatDb = await db();
    const { data: rows, error } = await chatDb
      .from("agenda_eventos")
      .select(campos)
      .eq("user_id", context.userId)
      .gte("inicio", f.de)
      .lt("inicio", f.ate)
      .order("inicio", { ascending: true })
      .limit(1000);
    const { listarGoogle } = await import("./google-agenda.server");
    const google: EventoAgenda[] = (await listarGoogle(context.userId, f.de, f.ate).catch(() => [])).map((g) => ({
      ...g, id: `google:${g.id}`, contato: null, origem: "google", visto: true,
    }));
    if (error) {
      if (tabelaAusente(error)) return { eventos: google, aviso: AVISO_SQL };
      throw new Error(error.message);
    }
    const todos = [...((rows ?? []) as EventoAgenda[]), ...google].sort((a, b) => a.inicio.localeCompare(b.inicio));
    return { eventos: todos, aviso: null as string | null };
  });

export const salvarEvento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id?: string | null; titulo: string; descricao?: string | null; inicio: string; fim: string; contato?: string | null }) => {
    const titulo = txt(i?.titulo, 160);
    if (!titulo) throw new Error("Informe o título.");
    const inicio = data(i?.inicio);
    const fim = data(i?.fim);
    if (fim <= inicio) throw new Error("O fim precisa ser depois do início.");
    return { id: txt(i?.id, 60), titulo, descricao: txt(i?.descricao, 2000), inicio, fim, contato: txt(i?.contato, 160) };
  })
  .handler(async ({ data: e, context }) => {
    const chatDb = await db();
    if (!e.id) {
      // Com Google conectado, o evento novo vai direto para o Google Agenda (evita duplicar).
      const { criarGoogle, tokenGoogle } = await import("./google-agenda.server");
      if (await tokenGoogle(context.userId).catch(() => null)) {
        await criarGoogle(context.userId, e);
        return { ok: true };
      }
    }
    const linha = { titulo: e.titulo, descricao: e.descricao, inicio: e.inicio, fim: e.fim, contato: e.contato };
    const q = e.id
      ? chatDb.from("agenda_eventos").update(linha).eq("id", e.id).eq("user_id", context.userId)
      : chatDb.from("agenda_eventos").insert({ ...linha, user_id: context.userId, visto: true });
    const { error } = await q;
    if (error) throw new Error(tabelaAusente(error) ? AVISO_SQL : error.message);
    return { ok: true };
  });

export const excluirEvento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => ({ id: String(i?.id ?? "") }))
  .handler(async ({ data: e, context }) => {
    const chatDb = await db();
    const { error } = await chatDb.from("agenda_eventos").delete().eq("id", e.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Avisos do menu: novos agendamentos não vistos e reuniões de hoje. */
export const avisosAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { inicioHoje: string; fimHoje: string }) => ({ de: data(i?.inicioHoje), ate: data(i?.fimHoje) }))
  .handler(async ({ data: f, context }) => {
    const chatDb = await db();
    const [novos, hoje] = await Promise.all([
      chatDb.from("agenda_eventos").select("id", { count: "exact", head: true }).eq("user_id", context.userId).eq("visto", false),
      chatDb.from("agenda_eventos").select("id", { count: "exact", head: true }).eq("user_id", context.userId).gte("inicio", f.de).lt("inicio", f.ate),
    ]);
    return { novos: novos.error ? 0 : novos.count ?? 0, hoje: hoje.error ? 0 : hoje.count ?? 0 };
  });

export const marcarAgendaVista = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const chatDb = await db();
    await chatDb.from("agenda_eventos").update({ visto: true }).eq("user_id", context.userId).eq("visto", false);
    return { ok: true };
  });

/** Somente reuniões futuras da conta dona, sem ler credenciais no navegador. */
export const avisoSalaAgenda = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { tokenGoogle } = await import("./google-agenda.server");
    if (await tokenGoogle(context.userId)) return null;
    const chatDb = await db();
    const { data: eventos, error } = await chatDb.from("agenda_eventos").select("id, descricao")
      .eq("user_id", context.userId).eq("origem", "ia").gt("inicio", new Date().toISOString())
      .order("inicio").limit(100);
    if (error) throw new Error("Não foi possível conferir os links das reuniões.");
    const { avisoSalaReuniao } = await import("./reuniao-link");
    return avisoSalaReuniao(false, eventos ?? []);
  });
