// Ponte entre o painel e o backend FastAPI do usuário (ligacao.py).
// O token de sessão do usuário é repassado no header Authorization, exatamente
// como o `usuario_autenticado()` do FastAPI espera. A URL do backend fica na
// secret LIGACAO_API_URL e nunca é exposta ao navegador.

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

const e164 = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Use o formato E.164, ex: +5511999999999");

function getBearerToken(): string {
  const authHeader = getRequest()?.headers?.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Sessão expirada. Entre novamente.");
  return token;
}

function getBackendUrl(): string {
  const base = process.env.LIGACAO_API_URL?.trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error(
      "Backend de ligação não configurado (LIGACAO_API_URL ausente).",
    );
  }
  return base;
}

type BackendResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; erro: string };

async function callBackend(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<BackendResult> {
  let url: string;
  let token: string;
  try {
    url = `${getBackendUrl()}${path}`;
    token = getBearerToken();
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, erro: "Não foi possível alcançar o servidor de ligação." };
  }

  const raw = await res.text().catch(() => "");
  let data: Record<string, unknown> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    data = Array.isArray(parsed)
      ? ({ itens: parsed } as Record<string, unknown>)
      : (parsed as Record<string, unknown>);
  } catch {
    data = {};
  }

  if (!res.ok) {
    const pareceHtml = /^\s*(<!doctype|<html)/i.test(raw);
    let detail: string;
    if (typeof data.detail === "string") {
      detail = data.detail;
    } else if (pareceHtml || res.status === 502 || res.status === 503 || res.status === 504) {
      detail =
        res.status === 401 || res.status === 403
          ? "Sessão recusada pelo servidor de ligação."
          : `O servidor de ligação está fora do ar ou reiniciando (erro ${res.status}). Verifique se o backend está rodando e tente novamente.`;
    } else {
      detail = raw ? `Erro ${res.status}: ${raw.slice(0, 300)}` : `Erro ${res.status}`;
    }
    if (/alg value is not allowed|Token inválido/i.test(detail)) {
      detail =
        "O backend recusou o token de sessão (assinatura ES256). Configure a verificação do JWT no ligacao.py usando o JWKS do projeto (algorithms=[\"ES256\"]).";
    }
    return { ok: false, erro: detail };
  }


  return { ok: true, data };
}

export type LinhaSip = {
  id: string;
  nome_identificacao: string;
  telefone_associado: string;
  /** SID do tronco de saída criado no LiveKit (começa com "ST_"). */
  livekit_trunk_id: string | null;
  sip_host?: string | null;
  sip_usuario?: string | null;
};

function normalizarLinha(l: Record<string, unknown>, i: number): LinhaSip {
  return {
    id: String(l.id ?? `${i}`),
    nome_identificacao: String(l.nome_identificacao ?? l.nome ?? "Linha"),
    telefone_associado: String(l.telefone_associado ?? l.telefone ?? ""),
    livekit_trunk_id:
      (l.livekit_trunk_id as string) ??
      (l.trunk_id as string) ??
      (l.sid as string) ??
      (l.st_id as string) ??
      null,
    sip_host: (l.sip_host as string) ?? null,
    sip_usuario: (l.sip_usuario as string) ?? null,
  };
}

/** Lista as linhas (troncos SIP) cadastradas pelo usuário, lendo direto do banco. */
export const listarLinhasSip = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    // Tabela do banco externo — não consta nos tipos gerados do projeto.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { data: rows, error } = await db
      .from("configuracoes_sip")
      .select("*")
      .eq("user_id", context.userId)
      .order("criado_em", { ascending: false });
    if (!error && rows) {
      return {
        ok: true as const,
        linhas: (rows as Record<string, unknown>[]).map((l, i) => normalizarLinha(l, i)),
      };
    }
    // Fallback: tenta o backend caso a tabela não exista no banco externo.
    const result = await callBackend("GET", "/api/meus_sips");
    if (!result.ok) return { ok: false as const, erro: result.erro, linhas: [] as LinhaSip[] };
    const bruto = Array.isArray(result.data.linhas)
      ? (result.data.linhas as Record<string, unknown>[])
      : Array.isArray(result.data.itens)
        ? (result.data.itens as Record<string, unknown>[])
        : [];
    return { ok: true as const, linhas: bruto.map(normalizarLinha) };
  });


export const criarLinhaSip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        nome_identificacao: z.string().trim().min(1, "Informe um nome"),
        telefone_associado: e164,
        sip_host: z.string().trim().min(1, "Informe o host SIP"),
        sip_usuario: z.string().trim().min(1, "Informe o usuário SIP"),
        sip_senha: z.string().min(1, "Informe a senha SIP"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Envia também aliases comuns dos campos, pois alguns backends esperam
    // nomes diferentes (host/usuario/senha) ao gravar na tabela.
    const payload = {
      ...data,
      nome: data.nome_identificacao,
      telefone: data.telefone_associado,
      numero: data.telefone_associado,
      host: data.sip_host,
      usuario: data.sip_usuario,
      senha: data.sip_senha,
      username: data.sip_usuario,
      password: data.sip_senha,
    };
    const result = await callBackend("POST", "/api/criar_trunk_sip", payload);

    // O backend às vezes cria o tronco no LiveKit e falha ao gravar no banco
    // (colunas nulas). Nesse caso recuperamos o ST_... da mensagem de erro e
    // gravamos a linha aqui mesmo, para o usuário não perder o cadastro.
    let trunkId: string | null = null;
    let mensagem = "Linha cadastrada!";
    if (!result.ok) {
      const recuperado = result.erro.match(/ST_[A-Za-z0-9]+/)?.[0] ?? null;
      if (!recuperado) return { ok: false as const, erro: result.erro };
      trunkId = recuperado;
      mensagem = "Linha cadastrada (gravada pelo painel).";
    } else {
      trunkId =
        ((result.data.livekit_trunk_id ??
          result.data.trunk_id ??
          result.data.sid) as string | undefined) ?? null;
      mensagem = (result.data.mensagem as string) ?? mensagem;
    }


    // Grava/atualiza direto no banco: o backend às vezes salva host/usuário/senha
    // como null, então o painel garante a persistência completa (inclui o ST...).
    let erroGravacao: string | null = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = supabaseAdmin as any;
      const registro: Record<string, unknown> = {
        user_id: context.userId,
        nome_identificacao: data.nome_identificacao,
        telefone_associado: data.telefone_associado,
        sip_host: data.sip_host,
        sip_usuario: data.sip_usuario,
        sip_senha: data.sip_senha,
        livekit_trunk_id: trunkId,
        sip_trunk_id: trunkId,
      };
      const gravar = async (reg: Record<string, unknown>) => {
        const { data: atualizado, error: erroUpdate } = await db
          .from("configuracoes_sip")
          .update(reg)
          .eq("user_id", context.userId)
          .eq("telefone_associado", data.telefone_associado)
          .select("id");
        if (erroUpdate) return erroUpdate;
        if (!atualizado || atualizado.length === 0) {
          const { error: erroInsert } = await db.from("configuracoes_sip").insert(reg);
          if (erroInsert) return erroInsert;
        }
        return null;
      };
      let erro = await gravar(registro);
      if (erro && /livekit_trunk_id/.test(String(erro.message ?? ""))) {
        const { livekit_trunk_id: _omit, ...semLivekit } = registro;
        void _omit;
        erro = await gravar(semLivekit);
      }
      if (erro) erroGravacao = String(erro.message ?? erro);
    } catch (e) {
      erroGravacao = (e as Error).message;
    }

    if (erroGravacao && !result.ok) {
      return {
        ok: false as const,
        erro: `Tronco criado no LiveKit (${trunkId}), mas não foi possível salvar no banco: ${erroGravacao}`,
      };
    }

    return {
      ok: true as const,
      mensagem,
      livekit_trunk_id: trunkId,
    };


  });

export const deletarLinhaSip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const result = await callBackend(
      "DELETE",
      `/api/deletar_sip/${encodeURIComponent(data.id)}`,
    );
    if (!result.ok) return { ok: false as const, erro: result.erro };
    return {
      ok: true as const,
      mensagem: (result.data.mensagem as string) ?? "Linha excluída.",
    };
  });

export const fazerLigacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        telefone_destino: e164,
        id_configuracao_sip: z.string().min(1, "Escolha uma linha"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const result = await callBackend("POST", "/api/fazer_ligacao", data);
    if (!result.ok) return { ok: false as const, erro: result.erro };
    return {
      ok: true as const,
      mensagem: (result.data.mensagem as string) ?? "Ligação disparada!",
      sala: (result.data.sala as string) ?? null,
    };
  });

// ============= Campanhas (discador automático) =============

export type LeadCampanha = { nome: string; telefone: string };

export type CampanhaBackend = {
  id: string;
  nome: string;
  status: string;
  progresso: number;
  total_leads: number;
  simultaneas: number;
  criado_em: string | null;
};

export type VoiceDashboardOverview = {
  activeNumbers: number;
  activeCampaigns: number;
  completedCalls: number | null;
  transfers: number | null;
};

export type LeadStatus =
  | "pendente"
  | "enfileirado"
  | "chamando"
  | "atendido"
  | "falhou";

export type LeadCampanhaItem = {
  id: string;
  nome: string;
  telefone: string;
  status: string;
  atualizado_em: string | null;
};

/** Cria a campanha no backend (POST /api/criar_campanha). */
export const criarCampanha = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        nome: z.string().trim().min(1, "Informe o nome da campanha"),
        id_configuracao_sip: z.string().min(1, "Escolha a linha SIP"),
        simultaneas: z.number().int().min(1).max(50),
        numero_transferencia: z
          .union([e164, z.literal("")])
          .optional()
          .transform((v) => (v ? v : undefined)),
        leads: z
          .array(z.object({ nome: z.string().trim().min(1), telefone: e164 }))
          .min(1, "Importe ao menos um contato válido"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const result = await callBackend("POST", "/api/criar_campanha", data);
    if (!result.ok) return { ok: false as const, erro: result.erro };
    return {
      ok: true as const,
      mensagem: (result.data.mensagem as string) ?? "Campanha iniciada!",
    };
  });

/** Lista as campanhas do usuário (GET /api/campanhas). */
export const listarCampanhas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const result = await callBackend("GET", "/api/campanhas");
    if (!result.ok) {
      return { ok: false as const, erro: result.erro, campanhas: [] as CampanhaBackend[] };
    }
    const bruto = Array.isArray(result.data.campanhas)
      ? (result.data.campanhas as Record<string, unknown>[])
      : Array.isArray(result.data.itens)
        ? (result.data.itens as Record<string, unknown>[])
        : [];
    const campanhas: CampanhaBackend[] = bruto.map((c) => ({
      id: String(c.id ?? crypto.randomUUID()),
      nome: String(c.nome ?? "Campanha"),
      status: String(c.status ?? "pendente"),
      progresso: Number(c.progresso ?? 0),
      total_leads: Number(c.total_leads ?? c.leads ?? 0),
      simultaneas: Number(c.simultaneas ?? 1),
      criado_em: (c.criado_em ?? c.created_at ?? null) as string | null,
    }));
    return { ok: true as const, campanhas };
  });

/** Indicadores de voz disponíveis para o dashboard. */
export const getVoiceDashboardOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ days: z.number().int().min(7).max(90) }).parse(input))
  .handler(async ({ data, context }): Promise<VoiceDashboardOverview> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { data: sipRows, error: sipError } = await db
      .from("configuracoes_sip")
      .select("id")
      .eq("user_id", context.userId);

    let activeNumbers = !sipError && sipRows ? sipRows.length : 0;
    if (sipError) {
      const sipResult = await callBackend("GET", "/api/meus_sips");
      if (sipResult.ok) {
        const rows = Array.isArray(sipResult.data.linhas)
          ? sipResult.data.linhas
          : Array.isArray(sipResult.data.itens)
            ? sipResult.data.itens
            : [];
        activeNumbers = rows.length;
      }
    }

    const campaignsResult = await callBackend("GET", "/api/campanhas");
    const campaigns = campaignsResult.ok
      ? Array.isArray(campaignsResult.data.campanhas)
        ? (campaignsResult.data.campanhas as Record<string, unknown>[])
        : Array.isArray(campaignsResult.data.itens)
          ? (campaignsResult.data.itens as Record<string, unknown>[])
          : []
      : [];
    const cutoff = Date.now() - data.days * 24 * 60 * 60 * 1000;
    const periodCampaigns = campaigns.filter((campaign) => {
      const value = campaign.criado_em ?? campaign.created_at;
      if (typeof value !== "string") return true;
      const timestamp = new Date(value).getTime();
      return Number.isNaN(timestamp) || timestamp >= cutoff;
    });

    return {
      activeNumbers,
      activeCampaigns: periodCampaigns.filter(
        (campaign) => String(campaign.status ?? "").toLowerCase() === "ativa",
      ).length,
      // O backend atual não expõe totais auditáveis de ligações e transferências.
      completedCalls: null,
      transfers: null,
    };
  });

/** Leads de uma campanha (GET /api/campanhas/{id}/leads). */
export const listarLeadsCampanha = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const result = await callBackend(
      "GET",
      `/api/campanhas/${encodeURIComponent(data.id)}/leads`,
    );
    if (!result.ok) {
      return { ok: false as const, erro: result.erro, leads: [] as LeadCampanhaItem[] };
    }
    const bruto = Array.isArray(result.data.leads)
      ? (result.data.leads as Record<string, unknown>[])
      : Array.isArray(result.data.itens)
        ? (result.data.itens as Record<string, unknown>[])
        : [];
    const leads: LeadCampanhaItem[] = bruto.map((l, i) => ({
      id: String(l.id ?? `${i}`),
      nome: String(l.nome ?? l.name ?? "—"),
      telefone: String(l.telefone ?? l.phone ?? ""),
      status: String(l.status ?? "pendente").toLowerCase(),
      atualizado_em: (l.atualizado_em ?? l.updated_at ?? null) as string | null,
    }));
    return { ok: true as const, leads };
  });

