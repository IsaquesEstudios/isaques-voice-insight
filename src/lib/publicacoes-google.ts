// Regras das publicações no YouTube e no Google Meu Negócio. Módulo puro, usado pela tela, pelo servidor e pelos testes.
import type { MidiaPostagem } from "./instagram-publicacoes";

export type OpcoesYoutube = { titulo: string; visibilidade: "public" | "unlisted" | "private"; infantil: boolean };
export const BOTOES = { BOOK: "Agendar", ORDER: "Pedir on-line", SHOP: "Comprar", LEARN_MORE: "Saiba mais", SIGN_UP: "Inscrever-se", CALL: "Ligar agora" } as const;
export type TipoBotao = keyof typeof BOTOES;
export type TipoNegocio = "NOVIDADE" | "OFERTA" | "EVENTO";
export const NOMES_TIPO_NEGOCIO: Record<TipoNegocio, string> = { NOVIDADE: "Novidade", OFERTA: "Oferta", EVENTO: "Evento" };
/** Datas no horário da empresa, como digitadas: "2027-01-31T18:00". */
export type OpcoesNegocio = { botao?: { tipo: TipoBotao; url?: string }; evento?: { titulo: string; inicio: string; fim: string }; oferta?: { cupom?: string; url?: string; termos?: string } };
type Entrada<T, O> = { tipo: T; legenda: string; midias: MidiaPostagem[]; opcoes: O; agendadoPara: string | null };
export type EntradaYoutube = Entrada<"VIDEO", { youtube: OpcoesYoutube }>;
export type EntradaNegocio = Entrada<TipoNegocio, { negocio: OpcoesNegocio }>;

export const LIMITES_GOOGLE = { tituloVideo: 100, descricaoBytes: 5000, textoNegocio: 1500, tituloEvento: 58 } as const;
const bytes = (t: string) => new TextEncoder().encode(t).length;

function horario(valor: string | null, agora: Date) {
  if (!valor) return null;
  const quando = new Date(valor);
  if (Number.isNaN(quando.getTime())) throw new Error("Data de agendamento inválida.");
  if (quando.getTime() <= agora.getTime()) throw new Error("Escolha um horário no futuro para agendar.");
  return quando.toISOString();
}
/** Só arquivos enviados pelo painel: o servidor não baixa endereços escolhidos por fora. */
function arquivo(m: MidiaPostagem | undefined, tipo: "IMAGE" | "VIDEO", aviso: string): MidiaPostagem {
  if (m?.tipo !== tipo || !m.caminho) throw new Error(aviso);
  return { tipo, caminho: m.caminho };
}

export function normalizarYoutube(e: EntradaYoutube, agora = new Date()): EntradaYoutube {
  if (e?.tipo !== "VIDEO" || e.midias?.length !== 1) throw new Error("Escolha um vídeo em MP4 ou MOV.");
  const midia = arquivo(e.midias[0], "VIDEO", "Escolha um vídeo em MP4 ou MOV.");
  const o = e.opcoes?.youtube, titulo = (o?.titulo ?? "").trim(), legenda = (e.legenda ?? "").trim();
  if (!titulo) throw new Error("Escreva o título do vídeo.");
  if (titulo.length > LIMITES_GOOGLE.tituloVideo) throw new Error("O título pode ter até 100 caracteres.");
  if (bytes(legenda) > LIMITES_GOOGLE.descricaoBytes) throw new Error("A descrição está longa demais para o YouTube.");
  if (/[<>]/.test(titulo + legenda)) throw new Error("O YouTube não aceita os sinais < e > no título ou na descrição.");
  if (!["public", "unlisted", "private"].includes(o.visibilidade)) throw new Error("Escolha quem pode ver o vídeo.");
  if (typeof o.infantil !== "boolean") throw new Error("Informe se o vídeo é feito para crianças.");
  return { tipo: "VIDEO", legenda, midias: [midia], opcoes: { youtube: { titulo, visibilidade: o.visibilidade, infantil: o.infantil } }, agendadoPara: horario(e.agendadoPara, agora) };
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const https = (v: string | undefined, aviso: string) => {
  const url = (v ?? "").trim();
  if (!/^https:\/\/[^\s/]+\.\S+$/i.test(url)) throw new Error(aviso);
  return url;
};

export function normalizarNegocio(e: EntradaNegocio, agora = new Date()): EntradaNegocio {
  if (!Object.hasOwn(NOMES_TIPO_NEGOCIO, e?.tipo ?? "")) throw new Error("Tipo de publicação inválido.");
  const legenda = (e.legenda ?? "").trim();
  if (!legenda) throw new Error("Escreva o texto da publicação.");
  if (legenda.length > LIMITES_GOOGLE.textoNegocio) throw new Error("O texto pode ter até 1.500 caracteres.");
  if ((e.midias ?? []).length > 1) throw new Error("O Google aceita uma foto por publicação.");
  const midias = (e.midias ?? []).map((m) => arquivo(m, "IMAGE", "A foto precisa ser uma imagem em JPEG."));
  const o = e.opcoes?.negocio ?? {}, negocio: OpcoesNegocio = {};
  if (e.tipo !== "NOVIDADE") {
    const v = o.evento, titulo = (v?.titulo ?? "").trim();
    if (!titulo) throw new Error(e.tipo === "OFERTA" ? "Escreva o título da oferta." : "Escreva o título do evento.");
    if (titulo.length > LIMITES_GOOGLE.tituloEvento) throw new Error("O título pode ter até 58 caracteres.");
    if (!LOCAL.test(v?.inicio ?? "") || !LOCAL.test(v?.fim ?? "")) throw new Error("Informe o início e o fim.");
    if (v!.fim <= v!.inicio) throw new Error("O fim precisa ser depois do início.");
    negocio.evento = { titulo, inicio: v!.inicio, fim: v!.fim };
  }
  if (e.tipo === "OFERTA") {
    const cupom = (o.oferta?.cupom ?? "").trim().slice(0, 58), termos = (o.oferta?.termos ?? "").trim().slice(0, 5000);
    negocio.oferta = { ...(cupom ? { cupom } : {}), ...(termos ? { termos } : {}), ...(o.oferta?.url?.trim() ? { url: https(o.oferta.url, "O link da oferta precisa começar com https://.") } : {}) };
  } else if (o.botao) {
    if (!Object.hasOwn(BOTOES, o.botao.tipo)) throw new Error("Botão inválido.");
    negocio.botao = o.botao.tipo === "CALL" ? { tipo: "CALL" } : { tipo: o.botao.tipo, url: https(o.botao.url, "O link do botão precisa começar com https://.") };
  }
  return { tipo: e.tipo, legenda, midias, opcoes: { negocio }, agendadoPara: horario(e.agendadoPara, agora) };
}

const data = (v: string) => { const [year, month, day] = v.slice(0, 10).split("-").map(Number); return { year, month, day }; };
const hora = (v: string) => { const [hours, minutes] = v.slice(11).split(":").map(Number); return { hours, minutes, seconds: 0, nanos: 0 }; };
export function corpoNegocio(p: { tipo: string; legenda: string; opcoes: { negocio?: OpcoesNegocio } }, fotoUrl?: string) {
  const o = p.opcoes.negocio ?? {};
  return {
    languageCode: "pt-BR", summary: p.legenda, topicType: p.tipo === "EVENTO" ? "EVENT" : p.tipo === "OFERTA" ? "OFFER" : "STANDARD",
    ...(o.botao ? { callToAction: { actionType: o.botao.tipo, ...(o.botao.url ? { url: o.botao.url } : {}) } } : {}),
    ...(o.evento ? { event: { title: o.evento.titulo, schedule: { startDate: data(o.evento.inicio), startTime: hora(o.evento.inicio), endDate: data(o.evento.fim), endTime: hora(o.evento.fim) } } } : {}),
    ...(o.oferta ? { offer: { ...(o.oferta.cupom ? { couponCode: o.oferta.cupom } : {}), ...(o.oferta.url ? { redeemOnlineUrl: o.oferta.url } : {}), ...(o.oferta.termos ? { termsConditions: o.oferta.termos } : {}) } } : {}),
    ...(fotoUrl ? { media: [{ mediaFormat: "PHOTO", sourceUrl: fotoUrl }] } : {}),
  };
}
