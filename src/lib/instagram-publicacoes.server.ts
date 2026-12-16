// Fila de publicações do Instagram: cria os contêineres na Meta, aguarda o processamento e publica.
// Cada passo é curto e reentrante, para rodar tanto pelo agendamento quanto pela tela aberta.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey } from "@/lib/whatsapp-ai.server";
import { corpoCarrossel, corpoMidia, situacaoLimite, type MidiaPostagem, type OpcoesPostagem, type TipoPostagem } from "./instagram-publicacoes";

const GRAPH = "https://graph.facebook.com/v26.0";
const TABELA = "instagram_postagens";
export const BUCKET_MIDIA = "instagram-midia";
const MINUTO = 60_000;

export type LinhaPostagem = {
  id: string; user_id: string; ig_id: string; tipo: TipoPostagem; legenda: string;
  midias: MidiaPostagem[]; opcoes: OpcoesPostagem; agendado_para: string; status: string;
  etapa: { filhos?: string[]; containerId?: string } | null; tentativas: number;
  erro: string | null; aviso: string | null; media_id: string | null; permalink: string | null;
  publicado_em: string | null; criado_em: string; atualizado_em: string;
};

async function graph<T>(path: string, token: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, {
    method: init?.method ?? "GET",
    ...(init?.body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_msg?: string } };
  if (!res.ok || json.error) throw new Error(json.error?.error_user_msg ?? json.error?.message ?? "Falha ao falar com o Instagram.");
  return json;
}

/** A tabela ainda não foi criada no banco externo. */
export function tabelaAusente(erro: { code?: string; message?: string } | null) {
  return Boolean(erro && (erro.code === "42P01" || erro.code === "PGRST205" || /instagram_postagens/.test(erro.message ?? "")));
}

export async function tokenDaConta(userId: string, igId: string) {
  const { data } = await chatDb.from("instagram_conexoes").select("token_ciphertext").eq("user_id", userId).eq("ig_id", igId).maybeSingle();
  if (!data?.token_ciphertext) throw new Error("Esta conta do Instagram não está mais conectada. Conecte novamente em Configurações.");
  return decryptApiKey(String(data.token_ciphertext));
}

/** Limite de publicações da conta, consultado direto na Meta. */
export async function consultarLimite(igId: string, token: string) {
  const r = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }[] }>(
    `/${igId}/content_publishing_limit?fields=quota_usage,config`, token,
  );
  const d = r.data?.[0];
  if (typeof d?.config?.quota_total !== "number") return null;
  return { ...situacaoLimite(d.quota_usage ?? 0, d.config.quota_total), horas: Math.round((d.config.quota_duration ?? 86400) / 3600) };
}

async function urlPublica(userId: string, m: { caminho?: string; url?: string }) {
  if (!m.caminho) return m.url ?? "";
  if (!m.caminho.startsWith(`${userId}/`)) throw new Error("Arquivo inválido.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUrl(m.caminho, 6 * 3600);
  if (error || !data) throw new Error("O arquivo enviado não está mais disponível. Crie a publicação novamente.");
  return data.signedUrl;
}

export async function removerArquivos(p: Pick<LinhaPostagem, "user_id" | "midias" | "opcoes">) {
  const caminhos = [...p.midias.map((m) => m.caminho), p.opcoes.capa?.caminho].filter((c): c is string => Boolean(c?.startsWith(`${p.user_id}/`)));
  if (!caminhos.length) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.storage.from(BUCKET_MIDIA).remove(caminhos).catch(() => undefined);
}

const agoraIso = () => new Date().toISOString();
const mensagem = (e: unknown) => (e instanceof Error ? e.message : "Falha ao publicar.").slice(0, 500);

async function gravar(id: string, de: string, campos: Record<string, unknown>) {
  const { data } = await chatDb.from(TABELA).update({ ...campos, atualizado_em: agoraIso() } as never).eq("id", id).eq("status", de).select("id");
  return Boolean(data?.length);
}

/** Avança um passo da publicação. Só um executor vence cada troca de status. */
export async function avancarPostagem(p: LinhaPostagem): Promise<void> {
  const parado = Date.now() - Date.parse(p.atualizado_em);

  if (p.status === "preparando" && parado > 10 * MINUTO) {
    await gravar(p.id, "preparando", { status: "agendado", etapa: null });
    return;
  }
  if (p.status === "publicando" && parado > 10 * MINUTO) {
    await gravar(p.id, "publicando", { status: "erro", erro: "Não foi possível confirmar a publicação. Confira no Instagram se ela já saiu antes de tentar de novo." });
    return;
  }

  if (p.status === "agendado") {
    if (Date.parse(p.agendado_para) > Date.now()) return;
    if (!(await gravar(p.id, "agendado", { status: "preparando", erro: null, tentativas: p.tentativas + 1 }))) return;
    try {
      const token = await tokenDaConta(p.user_id, p.ig_id);
      const capaUrl = p.opcoes.capa ? await urlPublica(p.user_id, p.opcoes.capa) : undefined;
      const ids: string[] = [];
      for (const m of p.midias) {
        const corpo = corpoMidia(p, m, await urlPublica(p.user_id, m), capaUrl);
        ids.push((await graph<{ id: string }>(`/${p.ig_id}/media`, token, { method: "POST", body: corpo })).id);
      }
      const etapa = p.tipo === "CARROSSEL" ? { filhos: ids } : { containerId: ids[0] };
      await gravar(p.id, "preparando", { status: "processando", etapa });
    } catch (e) {
      await gravar(p.id, "preparando", { status: "erro", erro: mensagem(e) });
    }
    return;
  }

  if (p.status !== "processando") return;
  try {
    const token = await tokenDaConta(p.user_id, p.ig_id);
    const situacao = async (id: string) => {
      const r = await graph<{ status_code?: string; status?: string }>(`/${id}?fields=status_code,status`, token);
      if (r.status_code === "ERROR") throw new Error(`O Instagram não aceitou a mídia. ${r.status ?? ""}`.trim());
      return r.status_code ?? "IN_PROGRESS";
    };
    const pendentes = p.etapa?.containerId ? [p.etapa.containerId] : (p.etapa?.filhos ?? []);
    const estados = await Promise.all(pendentes.map(situacao));
    if (estados.includes("EXPIRED")) {
      // Contêineres valem 24h na Meta: recomeça, no máximo três vezes.
      if (p.tentativas >= 3) throw new Error("O Instagram demorou demais para processar a mídia.");
      await gravar(p.id, "processando", { status: "agendado", etapa: null });
      return;
    }
    if (!estados.length || estados.some((s) => s !== "FINISHED")) {
      if (parado > 3 * 60 * MINUTO && !p.aviso) throw new Error("O Instagram demorou demais para processar a mídia.");
      return;
    }
    if (!p.etapa?.containerId) {
      const pai = await graph<{ id: string }>(`/${p.ig_id}/media`, token, { method: "POST", body: corpoCarrossel(p, p.etapa?.filhos ?? []) });
      await gravar(p.id, "processando", { etapa: { ...p.etapa, containerId: pai.id } });
      return;
    }

    const limite = await consultarLimite(p.ig_id, token).catch(() => null);
    if (limite?.esgotado) {
      await gravar(p.id, "processando", { aviso: `Limite de ${limite.total} publicações em ${limite.horas}h da Meta atingido. Esta publicação sai assim que houver vaga.` });
      return;
    }
    if (!(await gravar(p.id, "processando", { status: "publicando" }))) return;
    let mediaId: string;
    try {
      mediaId = (await graph<{ id: string }>(`/${p.ig_id}/media_publish`, token, { method: "POST", body: { creation_id: p.etapa.containerId } })).id;
    } catch (e) {
      await gravar(p.id, "publicando", { status: "erro", erro: mensagem(e) });
      return;
    }
    const avisos: string[] = [];
    if (p.opcoes.primeiroComentario) {
      await graph(`/${mediaId}/comments`, token, { method: "POST", body: { message: p.opcoes.primeiroComentario } })
        .catch(() => avisos.push("o primeiro comentário não foi enviado"));
    }
    if (p.opcoes.comentariosDesativados) {
      await graph(`/${mediaId}`, token, { method: "POST", body: { comment_enabled: false } })
        .catch(() => avisos.push("os comentários não foram desativados"));
    }
    const m = await graph<{ permalink?: string }>(`/${mediaId}?fields=permalink`, token).catch(() => ({}) as { permalink?: string });
    await gravar(p.id, "publicando", {
      status: "publicado", media_id: mediaId, permalink: m.permalink ?? null, publicado_em: agoraIso(), etapa: null,
      aviso: avisos.length ? `Publicado, mas ${avisos.join(" e ")}.` : null,
    });
    await removerArquivos(p);
  } catch (e) {
    await gravar(p.id, "processando", { status: "erro", erro: mensagem(e) });
  }
}

const EM_ANDAMENTO = ["preparando", "processando", "publicando"];

/** Publicações vencidas ou em andamento, de um dono (tela aberta) ou de todos (agendamento). */
export async function processarPostagensInstagram(filtro?: { userId: string; igId: string }, limite = 10) {
  let q = chatDb.from(TABELA).select("*")
    .or(`status.in.(${EM_ANDAMENTO.join(",")}),and(status.eq.agendado,agendado_para.lte."${agoraIso()}")`)
    .order("agendado_para", { ascending: true }).limit(limite);
  if (filtro) q = q.eq("user_id", filtro.userId).eq("ig_id", filtro.igId);
  const { data, error } = await q;
  if (error || !data) return { postagensInstagram: 0 };
  const { automacaoLiberada } = await import("./acesso.server");
  for (const linha of data as unknown as LinhaPostagem[]) {
    // Sem assinatura nem cortesia a publicação fica aguardando, sem sair.
    if (!(await automacaoLiberada(linha.user_id))) continue;
    await avancarPostagem(linha).catch(() => undefined);
  }
  return { postagensInstagram: data.length };
}
