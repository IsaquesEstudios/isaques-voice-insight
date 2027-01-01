// Conversa com a Meta para publicar no Instagram. A ordem dos passos e as tentativas ficam em publicacoes-fila.server.ts.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey } from "@/lib/whatsapp-ai.server";
import { corpoCarrossel, corpoMidia, situacaoLimite, type MidiaPostagem, type TipoPostagem } from "./instagram-publicacoes";
import { classificarErroMeta, ErroRede, type LinhaDestino } from "./publicacoes-regras";

const GRAPH = "https://graph.facebook.com/v26.0";
const ESPERA_MS = 25_000;

async function graph<T>(path: string, token: string, corpo?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${GRAPH}${path}`, {
      method: corpo ? "POST" : "GET", signal: AbortSignal.timeout(ESPERA_MS),
      headers: { Authorization: `Bearer ${token}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
  } catch {
    throw new ErroRede("O Instagram não respondeu.", "sem_resposta");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: Parameters<typeof classificarErroMeta>[0] }) | null;
  if (res.ok && !json) throw new ErroRede("O Instagram respondeu de forma incompleta.", "sem_resposta");
  if (!res.ok || json?.error) throw classificarErroMeta(json?.error, res.status);
  return json as T;
}

export async function tokenInstagram(userId: string, contaId: string) {
  const { data, error } = await chatDb.from("instagram_conexoes").select("token_ciphertext").eq("user_id", userId).eq("ig_id", contaId).maybeSingle();
  if (error) throw new ErroRede("Não foi possível consultar a conta conectada.", "temporario");
  if (!data?.token_ciphertext) throw new ErroRede("Esta conta do Instagram não está mais conectada. Conecte novamente em Configurações.", "definitivo");
  return decryptApiKey(String(data.token_ciphertext));
}

/** Limite de publicações desta conta, consultado direto na Meta. */
export async function limiteInstagram(contaId: string, token: string) {
  const r = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }[] }>(
    `/${contaId}/content_publishing_limit?fields=quota_usage,config`, token);
  const d = r.data?.[0];
  if (typeof d?.config?.quota_total !== "number") return null;
  return { ...situacaoLimite(d.quota_usage ?? 0, d.config.quota_total), horas: Math.round((d.config.quota_duration ?? 86400) / 3600) };
}

/** Entrega cada arquivo à Meta, em pequenos grupos, mantendo a ordem do carrossel. */
export async function enviarMidias(d: LinhaDestino, midias: { midia: MidiaPostagem; url: string }[], capaUrl: string | undefined, token: string) {
  const ids: string[] = [];
  for (let i = 0; i < midias.length; i += 5) {
    ids.push(...await Promise.all(midias.slice(i, i + 5).map(async ({ midia, url }) =>
      (await graph<{ id: string }>(`/${d.conta_id}/media`, token, corpoMidia({ ...d, tipo: d.tipo as TipoPostagem }, midia, url, capaUrl))).id)));
  }
  return ids;
}

export async function juntarCarrossel(d: LinhaDestino, token: string) {
  return (await graph<{ id: string }>(`/${d.conta_id}/media`, token, corpoCarrossel({ ...d, tipo: d.tipo as TipoPostagem }, d.filhos))).id;
}

export async function situacaoContainer(id: string, token: string) {
  const r = await graph<{ status_code?: string; status?: string }>(`/${id}?fields=status_code,status`, token);
  return { codigo: r.status_code ?? "IN_PROGRESS", detalhe: r.status };
}

export async function publicarContainer(d: LinhaDestino, token: string) {
  const r = await graph<{ id?: string }>(`/${d.conta_id}/media_publish`, token, { creation_id: d.container_id });
  if (!r.id) throw new ErroRede("O Instagram respondeu de forma incompleta.", "sem_resposta");
  return r.id;
}

/** Depois de publicada: link, primeiro comentário e bloqueio de comentários. Nada aqui desfaz a publicação. */
export async function finalizarPublicacao(d: LinhaDestino, mediaId: string, token: string) {
  const avisos: string[] = [];
  if (d.opcoes.primeiroComentario) {
    await graph(`/${mediaId}/comments`, token, { message: d.opcoes.primeiroComentario }).catch(() => avisos.push("o primeiro comentário não foi enviado"));
  }
  if (d.opcoes.comentariosDesativados) {
    await graph(`/${mediaId}`, token, { comment_enabled: false }).catch(() => avisos.push("os comentários não foram desativados"));
  }
  const m = await graph<{ permalink?: string }>(`/${mediaId}?fields=permalink`, token).catch(() => ({}) as { permalink?: string });
  return { permalink: m.permalink ?? null, aviso: avisos.length ? `Publicado, mas ${avisos.join(" e ")}.` : null };
}
