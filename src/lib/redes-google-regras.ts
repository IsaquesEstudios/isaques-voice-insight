// Regras do YouTube e do Google Meu Negócio. Módulo puro, usado pelo servidor, pelas telas e pelos testes.
import { ErroRede } from "./publicacoes-regras";

export type ServicoGoogle = "youtube" | "google_negocio";
export const NOMES_SERVICO: Record<ServicoGoogle, string> = { youtube: "YouTube", google_negocio: "Google Meu Negócio" };
export const PAGINA_CONFIGURACOES: Record<ServicoGoogle, string> = { youtube: "/youtube-configuracoes", google_negocio: "/google-negocio-configuracoes" };

const AUTH = "https://www.googleapis.com/auth";
/** Só o que as telas usam: o Google exige ver cada permissão em uso. */
export const ESCOPOS: Record<ServicoGoogle, readonly string[]> = {
  // A consulta de métricas exige youtube.readonly, segundo a documentação de reports.query.
  youtube: [`${AUTH}/youtube.force-ssl`, `${AUTH}/youtube.readonly`, `${AUTH}/yt-analytics.readonly`],
  google_negocio: [`${AUTH}/business.manage`],
};

export function validaServico(i: { servico: ServicoGoogle }) {
  if (i?.servico !== "youtube" && i?.servico !== "google_negocio") throw new Error("Rede inválida.");
  return { servico: i.servico };
}

/** A pessoa pode desmarcar permissões na tela do Google. */
export function permissoesCompletas(servico: ServicoGoogle, concedidas: string | undefined) {
  const lista = new Set((concedidas ?? "").split(/\s+/));
  return ESCOPOS[servico].every((e) => lista.has(e));
}

export type PeriodoDias = 7 | 28 | 90;
export function validaPeriodo(i: { dias: number }) {
  if (![7, 28, 90].includes(i?.dias)) throw new Error("Período inválido.");
  return { dias: i.dias as PeriodoDias };
}

/** Período que termina ontem: o dia de hoje ainda não está fechado no Google. */
export function periodo(dias: PeriodoDias, agora = new Date()) {
  const dia = (atras: number) => new Date(agora.getTime() - atras * 86_400_000).toISOString().slice(0, 10);
  return { inicio: dia(dias), fim: dia(1), todos: Array.from({ length: dias }, (_, i) => dia(dias - i)) };
}

export type CorpoErroGoogle = { error?: string | {
  message?: string; status?: string; errors?: { reason?: string }[];
  details?: { reason?: string; metadata?: Record<string, string> }[];
} };

/** Traduz a recusa do Google para o que a pessoa pode fazer a respeito. */
export function erroGoogle(servico: ServicoGoogle, corpo: CorpoErroGoogle | null, http: number): ErroRede {
  const nome = NOMES_SERVICO[servico];
  const e = typeof corpo?.error === "object" ? corpo.error : undefined;
  const motivos = new Set([...(e?.errors ?? []).map((x) => x.reason), ...(e?.details ?? []).map((x) => x.reason)]);
  const tem = (...m: string[]) => m.some((x) => motivos.has(x));
  if (http === 401 || tem("authError", "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "insufficientPermissions")) {
    return new ErroRede(`A autorização do ${nome} não vale mais. Conecte novamente em Configurações.`, "definitivo");
  }
  if (tem("accessNotConfigured", "SERVICE_DISABLED")) return new ErroRede(`O acesso ao ${nome} ainda não foi ativado no Google.`, "definitivo");
  if ((e?.details ?? []).some((d) => d.metadata?.["quota_limit_value"] === "0")) {
    return new ErroRede(`O Google ainda não liberou o acesso ao ${nome}.`, "definitivo");
  }
  if (tem("uploadLimitExceeded")) return new ErroRede("Este canal atingiu o limite de envios do YouTube. Tente novamente amanhã.", "limite");
  if (tem("quotaExceeded", "dailyLimitExceeded")) return new ErroRede(`O limite diário do ${nome} acabou. Ele volta amanhã.`, "limite");
  if (tem("commentsDisabled")) return new ErroRede("Os comentários deste vídeo estão desativados.", "definitivo");
  if (tem("youtubeSignupRequired")) return new ErroRede("Esta conta do Google ainda não tem um canal no YouTube.", "definitivo");
  if (http === 429 || tem("rateLimitExceeded", "userRateLimitExceeded")) return new ErroRede(`O ${nome} pediu para esperar um pouco. Tente novamente em alguns minutos.`, "temporario", true);
  if (http >= 500) return new ErroRede(`O ${nome} está instável agora. Tente novamente em alguns minutos.`, "temporario");
  if (http === 404) return new ErroRede(`O ${nome} não encontrou este item. Atualize a página.`, "definitivo");
  return new ErroRede(`O ${nome} recusou o pedido.${e?.message ? ` Motivo: ${e.message.replace(/<[^>]+>/g, "").slice(0, 300)}` : ""}`, "definitivo");
}
