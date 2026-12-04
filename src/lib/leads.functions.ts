import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

export const STATUS_LEAD = [
  { id: "novo", nome: "Novo" },
  { id: "em_contato", nome: "Em contato" },
  { id: "qualificado", nome: "Qualificado" },
  { id: "cliente", nome: "Cliente" },
  { id: "perdido", nome: "Perdido" },
] as const;

export type Lead = {
  id: string;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  whatsapp: string | null;
  status: string;
  anotacao: string | null;
  origem: string | null;
  created_at: string;
  /** Campos pedidos na configuração do atendente e respondidos pelo cliente. */
  dados?: Record<string, string> | null;
  agente_id?: string | null;
  agente_nome?: string | null;
};

export type LeadInput = {
  id?: string | null;
  nome?: string | null;
  telefone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  status?: string | null;
  anotacao?: string | null;
  origem?: string | null;
};

const AVISO_SQL =
  "A tabela de leads ainda não existe no banco externo. Rode o SQL docs/migrations/20261010_leads.sql.";

function tabelaAusente(error: { code?: string; message?: string } | null) {
  return error?.code === "PGRST205" || error?.code === "42P01" || /schema cache|does not exist/i.test(error?.message ?? "");
}

function colunaAusente(error: { code?: string; message?: string } | null) {
  return error?.code === "42703" || /column .* does not exist/i.test(error?.message ?? "");
}

async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}

const campos = "id, nome, telefone, email, whatsapp, status, anotacao, origem, created_at";
const camposIa = `${campos}, dados, agente_id, agente_nome`;
const AVISO_IA =
  "Para mostrar os dados capturados e o atendente de cada lead, rode no banco externo o SQL docs/migrations/20261102_leads_ia.sql.";
const txt = (v: unknown, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const digitos = (v: unknown) => {
  const d = typeof v === "string" ? v.replace(/\D/g, "") : "";
  return d ? d.slice(0, 20) : null;
};

export const listarLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const chatDb = await db();
    const consultar = (sel: string) =>
      chatDb.from("leads").select(sel).eq("user_id", context.userId).order("created_at", { ascending: false }).limit(2000);
    let aviso: string | null = null;
    let { data, error } = await consultar(camposIa);
    if (error && (colunaAusente(error) || !tabelaAusente(error))) {
      aviso = AVISO_IA;
      ({ data, error } = await consultar(campos));
    }
    if (error) {
      if (tabelaAusente(error)) return { leads: [] as Lead[], aviso: AVISO_SQL };
      throw new Error(error.message);
    }
    return { leads: (data ?? []) as unknown as Lead[], aviso };
  });

/** Busca um lead existente pelo WhatsApp, telefone ou e-mail (para abrir em modo edição). */
export const buscarLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { whatsapp?: string | null; telefone?: string | null; email?: string | null }) => ({
    whatsapp: digitos(i?.whatsapp),
    telefone: digitos(i?.telefone),
    email: txt(i?.email, 120)?.toLowerCase() ?? null,
  }))
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const tentativas: [string, string | null][] = [
      ["whatsapp", data.whatsapp],
      ["telefone", data.telefone],
      ["email", data.email],
    ];
    for (const [col, val] of tentativas) {
      if (!val) continue;
      const { data: row, error } = await chatDb
        .from("leads")
        .select(campos)
        .eq("user_id", context.userId)
        .eq(col, val)
        .limit(1)
        .maybeSingle<Lead>();
      if (error) {
        if (tabelaAusente(error)) return null;
        throw new Error(error.message);
      }
      if (row) return row;
    }
    return null;
  });

export const salvarLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: LeadInput) => {
    const status = txt(i?.status, 60) ?? "novo";
    return {
      id: typeof i?.id === "string" && /^[0-9a-f-]{36}$/i.test(i.id) ? i.id : null,
      nome: txt(i?.nome, 120),
      telefone: digitos(i?.telefone),
      email: txt(i?.email, 120)?.toLowerCase() ?? null,
      whatsapp: digitos(i?.whatsapp),
      status,
      anotacao: txt(i?.anotacao, 4000),
      origem: txt(i?.origem, 30),
    };
  })
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { id, ...resto } = data;
    const valores = { ...resto, updated_at: new Date().toISOString() };
    const q = id
      ? chatDb.from("leads").update(valores).eq("id", id).eq("user_id", context.userId)
      : chatDb.from("leads").insert({ ...valores, user_id: context.userId });
    const { data: row, error } = await q.select(campos).single<Lead>();
    if (error) throw new Error(tabelaAusente(error) ? AVISO_SQL : error.message);
    return row;
  });

export const excluirLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(i?.id ?? "")) throw new Error("Lead inválido.");
    return { id: i.id };
  })
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { error } = await chatDb.from("leads").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type StatusLead = { id: string; nome: string };

const AVISO_ESTRUTURA =
  "A tabela de estrutura de leads ainda não existe no banco externo. Rode o SQL docs/migrations/20261010_leads_estrutura.sql.";

/** Etiquetas (status) configuradas pelo usuário; usa o padrão quando ainda não houver configuração. */
export const obterEstruturaLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const chatDb = await db();
    const { data, error } = await chatDb
      .from("leads_estrutura")
      .select("status")
      .eq("user_id", context.userId)
      .maybeSingle<{ status: StatusLead[] }>();
    if (error && !tabelaAusente(error)) throw new Error(error.message);
    const lista = Array.isArray(data?.status) && data.status.length ? data.status : STATUS_LEAD.map((s) => ({ ...s }));
    return { status: lista as StatusLead[] };
  });

export const salvarEstruturaLeads = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { status: StatusLead[] }) => {
    const vistos = new Set<string>();
    const status = (Array.isArray(i?.status) ? i.status : [])
      .map((s) => ({ id: txt(s?.id, 60) ?? "", nome: txt(s?.nome, 40) ?? "" }))
      .filter((s) => s.id && s.nome && !vistos.has(s.id) && vistos.add(s.id))
      .slice(0, 30);
    if (!status.length) throw new Error("Mantenha pelo menos uma etiqueta.");
    return { status };
  })
  .handler(async ({ data, context }) => {
    const chatDb = await db();
    const { error } = await chatDb
      .from("leads_estrutura")
      .upsert({ user_id: context.userId, status: data.status, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error(tabelaAusente(error) ? AVISO_ESTRUTURA : error.message);
    return data;
  });
