// Métricas, avaliações e link do Google Meu Negócio (somente servidor).
// Avaliações pela API v4.9: o Google não anunciou a retirada dela, e a substituta ainda está em fase alfa.
import { chamarGoogle, tokenRedeGoogle } from "./redes-google-conexao.server";
import { periodo, type PeriodoDias } from "./redes-google-regras";

export const API_V4 = "https://mybusiness.googleapis.com/v4";
export async function empresaConectada(userId: string) {
  const c = await tokenRedeGoogle(userId, "google_negocio");
  return { ...c, caminho: `${String(c.dados["contaPai"])}/locations/${c.contaId}`, verificada: c.dados["verificada"] !== false };
}

const BUSCA = ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH"];
const MAPS = ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"];
type Serie = { dailyMetric: string; timeSeries?: { datedValues?: { date: { year: number; month: number; day: number }; value?: string }[] } };

export async function metricasNegocio(userId: string, dias: PeriodoDias, agora = new Date()) {
  const { token, contaId, verificada } = await empresaConectada(userId);
  const p = periodo(dias, agora);
  const q = new URLSearchParams();
  for (const m of [...BUSCA, ...MAPS, "CALL_CLICKS", "WEBSITE_CLICKS", "BUSINESS_DIRECTION_REQUESTS"]) q.append("dailyMetrics", m);
  for (const [lado, dia] of [["start_date", p.inicio], ["end_date", p.fim]] as const) {
    const [a, m, d] = dia.split("-").map(Number);
    q.set(`dailyRange.${lado}.year`, String(a)); q.set(`dailyRange.${lado}.month`, String(m)); q.set(`dailyRange.${lado}.day`, String(d));
  }
  const r = await chamarGoogle<{ multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: Serie[] }[] }>("google_negocio", token,
    `https://businessprofileperformance.googleapis.com/v1/locations/${contaId}:fetchMultiDailyMetricsTimeSeries?${q}`);
  const series = (r.multiDailyMetricTimeSeries ?? []).flatMap((x) => x.dailyMetricTimeSeries ?? []);
  const porDia = new Map(p.todos.map((dia) => [dia, 0]));
  const soma = (nomes: string[], noGrafico = false) => {
    let total = 0;
    for (const s of series) if (nomes.includes(s.dailyMetric)) for (const v of s.timeSeries?.datedValues ?? []) {
      const n = Number(v.value ?? 0), dia = `${v.date.year}-${String(v.date.month).padStart(2, "0")}-${String(v.date.day).padStart(2, "0")}`;
      total += n;
      if (noGrafico && porDia.has(dia)) porDia.set(dia, porDia.get(dia)! + n);
    }
    return total;
  };
  return {
    busca: soma(BUSCA, true), maps: soma(MAPS, true), ligacoes: soma(["CALL_CLICKS"]), site: soma(["WEBSITE_CLICKS"]), rotas: soma(["BUSINESS_DIRECTION_REQUESTS"]),
    porDia: [...porDia].map(([dia, valor]) => ({ dia, valor })), verificada,
  };
}

const NOTAS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
type Avaliacao = { reviewId: string; reviewer?: { displayName?: string }; starRating?: string; comment?: string; createTime?: string; reviewReply?: { comment?: string } };
const ler = (a: Avaliacao) => ({
  id: a.reviewId, autor: a.reviewer?.displayName || "Cliente do Google", nota: NOTAS[a.starRating ?? ""] ?? 0, texto: a.comment ?? "", em: a.createTime ?? null, resposta: a.reviewReply?.comment ?? null,
});

export async function avaliacoesNegocio(userId: string, pagina?: string) {
  const { token, caminho, verificada } = await empresaConectada(userId);
  const r = await chamarGoogle<{ reviews?: Avaliacao[]; averageRating?: number; totalReviewCount?: number; nextPageToken?: string }>("google_negocio", token,
    `${API_V4}/${caminho}/reviews?pageSize=20&orderBy=${encodeURIComponent("updateTime desc")}${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""}`);
  return { media: r.averageRating ?? null, total: r.totalReviewCount ?? 0, itens: (r.reviews ?? []).map(ler), proxima: r.nextPageToken ?? null, verificada };
}

export async function responderAvaliacao(userId: string, id: string, texto: string) {
  const { token, caminho } = await empresaConectada(userId);
  await chamarGoogle("google_negocio", token, `${API_V4}/${caminho}/reviews/${encodeURIComponent(id)}/reply`, { method: "PUT", corpo: { comment: texto } });
  return { ok: true };
}

export async function textoDaAvaliacao(userId: string, id: string) {
  const { token, caminho, nome } = await empresaConectada(userId);
  const a = ler(await chamarGoogle<Avaliacao>("google_negocio", token, `${API_V4}/${caminho}/reviews/${encodeURIComponent(id)}`));
  return { texto: a.texto, nota: a.nota, negocio: nome };
}

/** A mensagem é a mesma para qualquer cliente: o Google proíbe pedir avaliação só a quem ficou satisfeito. */
export async function linkAvaliacao(userId: string) {
  const { dados, nome } = await empresaConectada(userId);
  const url = typeof dados["linkAvaliacao"] === "string" ? dados["linkAvaliacao"] : null;
  return { url, mensagem: url ? `Olá! Sua opinião é importante para a ${nome}. Você pode contar como foi seu atendimento neste link: ${url}` : "" };
}
