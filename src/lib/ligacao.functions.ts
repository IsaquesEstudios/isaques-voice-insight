// Ponte entre o painel e o backend FastAPI do usuário (ligacao.py).
// O token de sessão do usuário é repassado no header Authorization, exatamente
// como o `usuario_autenticado()` do FastAPI espera. A URL do backend fica na
// secret LIGACAO_API_URL e nunca é exposta ao navegador.

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireAcesso } from "@/lib/acesso-middleware";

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
  /** Número comprado no painel: o sistema cuida dele, não dá para excluir como uma linha própria. */
  do_painel?: boolean;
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
    do_painel: l.sip_usuario === "painel-omniasyn",
  };
}

/** Lista as linhas (troncos SIP) cadastradas pelo usuário, lendo direto do banco. */
export const listarLinhasSip = createServerFn({ method: "GET" })
  .middleware([requireAcesso])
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
  .middleware([requireAcesso])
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
    const { numeroDeOutraConta } = await import("./linha-sip.server");
    try {
      if (await numeroDeOutraConta(context.userId, data.telefone_associado))
        return { ok: false as const, erro: "Este número já está cadastrado em outra conta." };
    } catch (e) {
      return { ok: false as const, erro: (e as Error).message };
    }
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
  .middleware([requireAcesso])
  .inputValidator((input) => z.object({ id: z.string().min(1) }).parse(input))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: linha, error } = await (chatDb as any).from("configuracoes_sip").select("sip_usuario").eq("id", data.id).eq("user_id", context.userId).maybeSingle();
    if (error || !linha) return { ok: false as const, erro: "Linha não encontrada nesta conta." };
    if (linha.sip_usuario === "painel-omniasyn") return { ok: false as const, erro: "Este número foi comprado no painel. Use Cancelar, em Ligações → Números." };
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

/** Dados do assistente virtual escolhido, lidos do dono da conta e repassados ao servidor de ligação. */
async function assistenteDaLigacao(userId: string, id: string | undefined) {
  if (!id) return null;
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { promptUnificado } = await import("./assistente-config");
  let { data, error } = await chatDb
    .from("whatsapp_ai_agents")
    .select("id, name, mission, tone, language, restrictions, knowledge, quando_redirecionar, assuntos")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    ({ data, error } = await chatDb
      .from("whatsapp_ai_agents")
      .select("id, name, mission, tone, language, restrictions, knowledge")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle() as never);
  }
  const a = data as Record<string, unknown> | null;
  if (error || !a) throw new Error("Assistente virtual não encontrado.");
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    id: String(a["id"]),
    nome: texto(a["name"]),
    missao: texto(a["mission"]),
    tom: texto(a["tone"]),
    idioma: texto(a["language"]),
    restricoes: texto(a["restrictions"]),
    prompt: promptUnificado(a as never).slice(0, 60_000),
  };
}

const idAssistente = z.string().uuid("Assistente inválido").optional();
const promptFuncionamento = z.string().trim().max(4000, "O prompt de funcionamento aceita até 4.000 caracteres.").optional();

export const fazerLigacao = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input) =>
    z
      .object({
        telefone_destino: e164,
        id_configuracao_sip: z.string().min(1, "Escolha uma linha"),
        id_assistente: idAssistente,
        prompt_funcionamento: promptFuncionamento,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    let assistente: Awaited<ReturnType<typeof assistenteDaLigacao>>;
    try {
      assistente = await assistenteDaLigacao(context.userId, data.id_assistente);
    } catch (e) {
      return { ok: false as const, erro: (e as Error).message };
    }
    const { autorizarLigacao, encerrarChamada, informarSala } = await import("./voz.server");
    const autorizada = await autorizarLigacao(context.userId, { linhaId: data.id_configuracao_sip, destino: data.telefone_destino, origem: "ia" });
    if (autorizada && !autorizada.ok) return { ok: false as const, erro: autorizada.erro };
    const result = await callBackend("POST", "/api/fazer_ligacao", {
      telefone_destino: data.telefone_destino,
      id_configuracao_sip: data.id_configuracao_sip,
      ...(assistente ? { id_assistente: assistente.id, assistente } : {}),
      ...(data.prompt_funcionamento ? { prompt_funcionamento: data.prompt_funcionamento } : {}),
      ...(autorizada ? { max_segundos: autorizada.maxSegundos } : {}),
    });
    if (!result.ok) {
      if (autorizada) await encerrarChamada(autorizada.id).catch(() => undefined);
      return { ok: false as const, erro: result.erro };
    }
    if (autorizada && typeof result.data.sala === "string" && result.data.sala) await informarSala(autorizada.id, result.data.sala);
    return {
      ok: true as const,
      mensagem: (result.data.mensagem as string) ?? "Ligação disparada!",
      sala: (result.data.sala as string) ?? null,
    };
  });

// ============= Ligação pelo computador (a pessoa fala pelo microfone) =============

function salaDoUsuario(userId: string) {
  return `ligacao-pc-${userId.slice(0, 8)}-`;
}

/** Cria a sala, disca pelo tronco da linha escolhida e devolve o acesso do navegador. */
export const iniciarLigacaoPc = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input) =>
    z.object({ telefone_destino: e164, id_configuracao_sip: z.string().min(1, "Escolha uma linha") }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabaseAdmin as any;
    const { data: linha } = await db
      .from("configuracoes_sip")
      .select("*")
      .eq("id", data.id_configuracao_sip)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!linha) return { ok: false as const, erro: "Número de origem não encontrado nesta conta." };
    const tronco = normalizarLinha(linha as Record<string, unknown>, 0).livekit_trunk_id;
    if (!tronco) {
      return { ok: false as const, erro: "Este número ainda não tem tronco de saída. Cadastre-o novamente em Configurações → Voz." };
    }
    const { createLivekitRoom, createLivekitSipParticipant, deleteLivekitRoom, getLivekitEnv, signLivekitJwt } =
      await import("./livekit.server");
    let env: ReturnType<typeof getLivekitEnv>;
    try {
      env = getLivekitEnv();
    } catch {
      return { ok: false as const, erro: "O serviço de voz ainda não está configurado neste painel." };
    }
    const sala = `${salaDoUsuario(context.userId)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const identidade = `telefone-${data.telefone_destino.replace(/\D/g, "")}`;
    const { autorizarLigacao, encerrarChamada } = await import("./voz.server");
    const autorizada = await autorizarLigacao(context.userId, { linhaId: data.id_configuracao_sip, destino: data.telefone_destino, origem: "pc", sala, identidade });
    if (autorizada && !autorizada.ok) return { ok: false as const, erro: autorizada.erro };
    // O agente de IA não deve entrar: a conversa é entre a pessoa e o destino.
    const metadata = JSON.stringify({ modo: "humano", sem_agente: true, origem: "painel" });
    try {
      await createLivekitRoom(env, sala, metadata, { emptyTimeout: 60, maxParticipants: 3, departureTimeout: 5 });
      await createLivekitSipParticipant(env, {
        trunkId: tronco,
        numero: data.telefone_destino,
        room: sala,
        identity: identidade,
        nome: data.telefone_destino,
        ...(autorizada ? { maxSegundos: autorizada.maxSegundos } : {}),
      });
    } catch (e) {
      console.error("Ligação pelo computador falhou:", e);
      await deleteLivekitRoom(env, sala).catch(() => undefined);
      if (autorizada) await encerrarChamada(autorizada.id).catch(() => undefined);
      const detalhe = e instanceof Error ? e.message : "";
      const motivo = /401|403|unauthor|permission/i.test(detalhe)
        ? "O serviço de voz recusou a autorização para discar."
        : /trunk|not found|404/i.test(detalhe)
          ? "O tronco deste número não foi encontrado no serviço de voz. Cadastre o número novamente."
          : "A operadora não completou a discagem. Confira o número de destino e os dados do tronco.";
      return { ok: false as const, erro: motivo };
    }
    const token = await signLivekitJwt(env, {
      identity: `painel-${context.userId.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`,
      displayName: "Painel",
      room: sala,
      ttlSeconds: 3600,
    });
    return { ok: true as const, token, serverUrl: env.url, sala };
  });

/** Desliga a ligação do computador (encerra a sala e derruba a chamada). */
export const encerrarLigacaoPc = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input) => z.object({ sala: z.string().min(10).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    if (!data.sala.startsWith(salaDoUsuario(context.userId))) return { ok: false as const };
    const { deleteLivekitRoom, getLivekitEnv } = await import("./livekit.server");
    await deleteLivekitRoom(getLivekitEnv(), data.sala).catch(() => undefined);
    return { ok: true as const };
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
  .middleware([requireAcesso])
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
          .array(
            z.object({
              nome: z.string().trim().min(1),
              telefone: e164,
              campos: z.record(z.string().max(60), z.string().max(500)).optional(),
            }),
          )
          .min(1, "Importe ao menos um contato válido"),
        id_assistente: idAssistente,
        prompt_ligacao: z.string().trim().max(8000, "O prompt da ligação aceita até 8.000 caracteres.").optional(),
        prompt_funcionamento: promptFuncionamento,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { camposDesconhecidos } = await import("./campanha-csv");
    const campos = [...new Set(data.leads.flatMap((l) => Object.keys(l.campos ?? {})))];
    const faltando = camposDesconhecidos(data.prompt_ligacao ?? "", campos);
    if (faltando.length) {
      return {
        ok: false as const,
        erro: `O prompt usa campos que não existem na lista: ${faltando.map((c) => `[${c}]`).join(", ")}.`,
      };
    }
    let assistente: Awaited<ReturnType<typeof assistenteDaLigacao>>;
    try {
      assistente = await assistenteDaLigacao(context.userId, data.id_assistente);
    } catch (e) {
      return { ok: false as const, erro: (e as Error).message };
    }
    const { autorizarCampanha } = await import("./voz.server");
    const recusa = await autorizarCampanha(context.userId, { linhaId: data.id_configuracao_sip, telefones: data.leads.map((l) => l.telefone), simultaneas: data.simultaneas });
    if (recusa) return { ok: false as const, erro: recusa };
    const { id_assistente: _id, prompt_ligacao, prompt_funcionamento, ...resto } = data;
    void _id;
    const result = await callBackend("POST", "/api/criar_campanha", {
      ...resto,
      campos,
      ...(prompt_ligacao ? { prompt_ligacao } : {}),
      ...(prompt_funcionamento ? { prompt_funcionamento } : {}),
      ...(assistente ? { id_assistente: assistente.id, assistente } : {}),
    });
    if (!result.ok) return { ok: false as const, erro: result.erro };
    return {
      ok: true as const,
      mensagem: (result.data.mensagem as string) ?? "Campanha iniciada!",
    };
  });

/** Lista as campanhas do usuário (GET /api/campanhas). */
export const listarCampanhas = createServerFn({ method: "GET" })
  .middleware([requireAcesso])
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
  .middleware([requireAcesso])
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
  .middleware([requireAcesso])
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

