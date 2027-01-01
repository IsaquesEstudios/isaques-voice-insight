// Métricas e comentários do YouTube (somente servidor).
import { ErroRede } from "./publicacoes-regras";
import { chamarGoogle, tokenRedeGoogle } from "./redes-google-conexao.server";
import { periodo, type PeriodoDias } from "./redes-google-regras";

const API = "https://www.googleapis.com/youtube/v3";
const api = <T>(token: string, caminho: string, init?: { method?: string; corpo?: unknown }) => chamarGoogle<T>("youtube", token, `${API}/${caminho}`, init);

async function titulos(token: string, ids: string[]) {
  const unicos = [...new Set(ids.filter(Boolean))].slice(0, 50);
  if (!unicos.length) return new Map<string, string>();
  const r = await api<{ items?: { id: string; snippet?: { title?: string } }[] }>(token, `videos?part=snippet&id=${unicos.map(encodeURIComponent).join(",")}`).catch(() => ({ items: [] }));
  return new Map((r.items ?? []).map((v) => [v.id, v.snippet?.title ?? ""]));
}

type Relatorio = { rows?: (string | number)[][] };
export async function metricasYoutube(userId: string, dias: PeriodoDias, agora = new Date()) {
  const { token } = await tokenRedeGoogle(userId, "youtube");
  const p = periodo(dias, agora);
  const relatorio = (extra: Record<string, string>) => chamarGoogle<Relatorio>("youtube", token,
    `https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams({ ids: "channel==MINE", startDate: p.inicio, endDate: p.fim, ...extra })}`);
  const [porDia, porVideo, canal] = await Promise.all([
    relatorio({ metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost", dimensions: "day", sort: "day" }),
    relatorio({ metrics: "views,estimatedMinutesWatched", dimensions: "video", sort: "-views", maxResults: "10" }),
    api<{ items?: { statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } }[] }>(token, "channels?part=statistics&mine=true"),
  ]);
  const linhas = porDia.rows ?? [];
  const soma = (i: number) => linhas.reduce((t, l) => t + Number(l[i] ?? 0), 0);
  const visitas = new Map(linhas.map((l) => [String(l[0]), Number(l[1] ?? 0)]));
  const videos = porVideo.rows ?? [];
  const nomes = await titulos(token, videos.map((v) => String(v[0])));
  const e = canal.items?.[0]?.statistics;
  return {
    visualizacoes: soma(1), minutos: soma(2), inscritosGanhos: soma(3), inscritosPerdidos: soma(4),
    inscritos: !e || e.hiddenSubscriberCount ? null : Number(e.subscriberCount ?? 0),
    porDia: p.todos.map((dia) => ({ dia, valor: visitas.get(dia) ?? 0 })),
    videos: videos.map((v) => ({ id: String(v[0]), titulo: nomes.get(String(v[0])) || "Vídeo removido ou sem título", visualizacoes: Number(v[1] ?? 0), minutos: Number(v[2] ?? 0) })),
  };
}

type Comentario = { id: string; snippet: { authorDisplayName?: string; textDisplay?: string; textOriginal?: string; publishedAt?: string } };
type Conversa = { id: string; snippet: { channelId?: string; videoId?: string; canReply?: boolean; topLevelComment: Comentario }; replies?: { comments?: Comentario[] } };
const textoDe = (c: Comentario) => c.snippet.textOriginal ?? c.snippet.textDisplay ?? "";
const autorDe = (c: Comentario) => c.snippet.authorDisplayName || "Pessoa do YouTube";

export async function comentariosYoutube(userId: string, pagina?: string) {
  const { token, contaId } = await tokenRedeGoogle(userId, "youtube");
  const q = new URLSearchParams({ part: "snippet,replies", allThreadsRelatedToChannelId: contaId, order: "time", maxResults: "20", textFormat: "plainText", ...(pagina ? { pageToken: pagina } : {}) });
  const r = await api<{ items?: Conversa[]; nextPageToken?: string }>(token, `commentThreads?${q}`);
  const conversas = r.items ?? [];
  const nomes = await titulos(token, conversas.map((c) => c.snippet.videoId ?? ""));
  return {
    itens: conversas.map((c) => ({
      id: c.id, videoId: c.snippet.videoId ?? null, videoTitulo: c.snippet.videoId ? nomes.get(c.snippet.videoId) || "Vídeo" : "Comentário no canal",
      autor: autorDe(c.snippet.topLevelComment), texto: textoDe(c.snippet.topLevelComment), em: c.snippet.topLevelComment.snippet.publishedAt ?? null,
      respostas: (c.replies?.comments ?? []).map((x) => ({ id: x.id, autor: autorDe(x), texto: textoDe(x) })), podeResponder: c.snippet.canReply !== false,
    })),
    proxima: r.nextPageToken ?? null,
  };
}

/** Lê a conversa no YouTube e confere se ela é do canal conectado. */
async function conversaDoCanal(userId: string, id: string) {
  const conexao = await tokenRedeGoogle(userId, "youtube");
  const r = await api<{ items?: Conversa[] }>(conexao.token, `commentThreads?part=snippet&textFormat=plainText&id=${encodeURIComponent(id)}`);
  const c = r.items?.[0];
  if (!c || c.snippet.channelId !== conexao.contaId) throw new ErroRede("Este comentário não está no seu canal. Atualize a página.", "definitivo");
  return { ...conexao, conversa: c };
}

export async function responderComentarioYoutube(userId: string, id: string, texto: string) {
  const { token, conversa } = await conversaDoCanal(userId, id);
  const r = await api<Comentario>(token, "comments?part=snippet", { method: "POST", corpo: { snippet: { parentId: conversa.snippet.topLevelComment.id, textOriginal: texto } } });
  return { id: r.id };
}

export async function textoDoComentario(userId: string, id: string) {
  const { conversa, nome } = await conversaDoCanal(userId, id);
  return { texto: textoDe(conversa.snippet.topLevelComment), negocio: nome };
}
