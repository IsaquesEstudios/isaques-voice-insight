export type FiltroDirect = "todos" | "ia" | "pendente";
export type PostContatoInstagram = {
  id?: string; caption?: string; like_count?: number; comments_count?: number;
  timestamp?: string; media_type?: string; permalink?: string; media_url?: string; thumbnail_url?: string;
};

export function correspondeDirect(filtro: FiltroDirect, automatico: boolean, manual: boolean, busca: string, nome: string, finalizada = false) {
  const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ia = automatico && !manual;
  return (filtro === "todos" || (filtro === "ia" ? ia : !ia && !finalizada)) && normalizar(nome).includes(normalizar(busca.trim()));
}

/** Pausa da IA em uma conversa (atendente assumiu, transferência ou conclusão) vale por este tempo. */
export const PAUSA_DIRECT_MS = 24 * 60 * 60 * 1000;

/** A pausa só segura a IA por 24h desde a última ação da equipe; depois, a IA volta a atender sozinha. */
export function pausaDirectAtiva(manual: boolean | null | undefined, atualizadoEm: string | null | undefined, agora = Date.now()) {
  if (!manual) return false;
  const t = Date.parse(atualizadoEm ?? "");
  return Number.isNaN(t) || agora - t < PAUSA_DIRECT_MS;
}

export function cachePerfilValido(atualizado: string, agora = Date.now()) {
  const idade = agora - Date.parse(atualizado);
  return idade >= 0 && idade < 24 * 60 * 60 * 1000;
}

export function calcularMetricasContato(posts: PostContatoInstagram[], seguidores: number | null) {
  const likesHidden = posts.some((p) => p.like_count == null);
  const curtidas = posts.flatMap((p) => typeof p.like_count === "number" ? [p.like_count] : []);
  const comentarios = posts.flatMap((p) => typeof p.comments_count === "number" ? [p.comments_count] : []);
  const media = (ns: number[]) => ns.length ? ns.reduce((a, n) => a + n, 0) / ns.length : null;
  // Se uma publicação oculta curtidas, a taxa inteira usa só comentários: nunca interpreta ausência como zero.
  const interacoes = posts.flatMap((p) => {
    if (likesHidden) return typeof p.comments_count === "number" ? [p.comments_count] : [];
    return typeof p.like_count === "number" && typeof p.comments_count === "number" ? [p.like_count + p.comments_count] : [];
  });
  const engajamento = media(interacoes);
  const taxa = seguidores && engajamento != null ? Math.round(engajamento / seguidores * 1000) / 10 : null;
  const datas = posts.flatMap((p) => p.timestamp && Number.isFinite(Date.parse(p.timestamp)) ? [Date.parse(p.timestamp)] : []);
  const intervalo = datas.length > 1 ? Math.max(...datas) - Math.min(...datas) : 0;
  const porSemana = intervalo > 0 ? Math.round(datas.length / (intervalo / (7 * 86400000)) * 10) / 10 : null;
  const formatos = new Map<string, number[]>();
  for (const p of posts) {
    if (!p.media_type || p.comments_count == null || (!likesHidden && p.like_count == null)) continue;
    const valor = p.comments_count + (likesHidden ? 0 : (p.like_count ?? 0));
    formatos.set(p.media_type, [...(formatos.get(p.media_type) ?? []), valor]);
  }
  const melhor = [...formatos].sort((a, b) => (media(b[1]) ?? 0) - (media(a[1]) ?? 0))[0]?.[0] ?? null;
  return { engagement_rate: taxa, avg_likes: media(curtidas), avg_comments: media(comentarios), posts_per_week: porSemana,
    best_format: melhor, likes_hidden: likesHidden,
    nivel: taxa == null ? null : taxa < 1 ? "baixo" : taxa <= 3 ? "médio" : "alto" };
}

export type PerfilContatoInstagram = {
  status: "available" | "unavailable"; name?: string; username?: string; profile_pic?: string | null;
  is_verified_user?: boolean; is_user_follow_business?: boolean; is_business_follow_user?: boolean;
  is_professional?: boolean; follower_count?: number; follows_count?: number; media_count?: number;
  biography?: string; website?: string; posts?: PostContatoInstagram[];
  metricas?: ReturnType<typeof calcularMetricasContato>;
};
const AREAS_ASSISTENTE: Record<string, string> = { suporte: "Suporte", vendas: "Vendas", educacao: "Educação" };

/** Quem assina o encerramento: o assistente quando a IA estava atendendo; senão, a pessoa da equipe. */
export function atendenteEncerramento(e: {
  iaAtendendo: boolean;
  agente: { name?: string | null; area?: string | null } | null;
  membro: { nome?: string | null; funcao?: string | null };
}) {
  if (e.iaAtendendo && e.agente?.name) {
    const area = e.agente.area ?? "";
    return { nome: e.agente.name, area: AREAS_ASSISTENTE[area] ?? (area || "Atendimento") };
  }
  return { nome: e.membro.nome || "nossa equipe", area: e.membro.funcao || "Atendimento" };
}

/** Mesmo aviso de encerramento usado no WhatsApp. */
export function mensagemEncerramento(atendente: string, area: string) {
  return `✅ Atendimento encerrado.\nVocê foi atendido(a) por ${atendente} — ${area}.\nObrigado pelo contato! Se precisar de algo, é só enviar uma nova mensagem.`;
}
