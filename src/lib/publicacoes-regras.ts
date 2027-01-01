// Regras da fila de publicações que valem para qualquer rede. Módulo puro, usado pelo servidor e pelos testes.
import type { MidiaPostagem, OpcoesPostagem, TipoPostagem } from "./instagram-publicacoes";
import type { OpcoesNegocio, OpcoesYoutube, TipoNegocio } from "./publicacoes-google";

export type Rede = "instagram" | "facebook" | "tiktok" | "youtube" | "google_negocio";
/** Redes em que já é possível publicar; o banco aceita as demais, que entram quando tiverem envio próprio. */
export const REDES_PUBLICACAO: readonly Rede[] = ["instagram", "youtube", "google_negocio"];
export const NOMES_REDE: Record<Rede, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", google_negocio: "Google Meu Negócio" };

export type StatusDestino = "agendado" | "preparando" | "processando" | "pronto" | "publicando" | "publicado" | "vencido" | "erro";
export type LinhaDestino = {
  id: string; publicacao_id: string; user_id: string; rede: Rede; conta_id: string; tipo: TipoPostagem | "VIDEO" | TipoNegocio; legenda: string;
  opcoes: OpcoesPostagem & { youtube?: OpcoesYoutube; negocio?: OpcoesNegocio }; agendado_para: string; status: StatusDestino; filhos: string[]; container_id: string | null;
  preparado_em: string | null; recebido_em: string | null; publicando_em: string | null; tentativas: number; proxima_em: string | null;
  reserva: string | null; reservado_ate: string | null; erro: string | null; aviso: string | null; media_id: string | null;
  permalink: string | null; publicado_em: string | null; criado_em: string; atualizado_em: string;
};
export type Conteudo = { midias: MidiaPostagem[]; arquivos_liberados_em: string | null };

export const MAX_TENTATIVAS = 3;
export const REENVIAR = "O arquivo já foi apagado do painel. Crie a publicação novamente com o arquivo.";

/** Falha vinda da rede, com o que dá para fazer a respeito. */
export class ErroRede extends Error {
  constructor(mensagem: string, readonly tipo: "definitivo" | "temporario" | "limite" | "sem_resposta", /** A rede garantiu que nada foi criado. */ readonly nadaCriado = false) {
    super(mensagem);
  }
}

type ErroGraph = { message?: string; error_user_msg?: string; code?: number; error_subcode?: number; is_transient?: boolean };
const LIMITE = new Set([2207042]);
// Falhas que a Meta orienta a repetir (servidor, download demorado, contêiner ainda não pronto).
const TEMPORARIOS = new Set([2207001, 2207003, 2207008, 2207020, 2207027, 2207032, 2207053]);
const CODIGOS_TEMPORARIOS = new Set([-1, -2, 1, 2, 4, 17, 32, 613]);

export function classificarErroMeta(erro: ErroGraph | undefined, http: number): ErroRede {
  const texto = erro?.error_user_msg ?? erro?.message ?? "Falha ao falar com a rede social.";
  const sub = erro?.error_subcode ?? 0;
  const codigo = erro?.code ?? 0;
  if (LIMITE.has(sub)) return new ErroRede(texto, "limite");
  if (codigo === 190) return new ErroRede("A autorização da conta expirou. Conecte a conta novamente e tente de novo.", "definitivo");
  if (TEMPORARIOS.has(sub)) return new ErroRede(texto, "temporario");
  // Com subcódigo conhecido, a causa é específica (arquivo, conta restrita, bloqueio por spam): repetir não resolve.
  if (sub >= 2207000 && sub < 2208000) return new ErroRede(texto, "definitivo");
  if (erro?.is_transient || CODIGOS_TEMPORARIOS.has(codigo) || http >= 500 || http === 429) return new ErroRede(texto, "temporario");
  return new ErroRede(texto, "definitivo");
}

/** O contêiner com erro informa o subcódigo no texto do status. */
export function erroDoContainer(status: string | undefined): ErroRede {
  const sub = Number(/\b(2207\d{3})\b/.exec(status ?? "")?.[1] ?? 0);
  return new ErroRede(`O Instagram não aceitou a mídia. ${status ?? ""}`.trim(), TEMPORARIOS.has(sub) ? "temporario" : "definitivo");
}

/** Espera entre tentativas: 1, 3 e 9 minutos. */
export const esperaTentativa = (tentativas: number) => 60_000 * 3 ** Math.min(Math.max(tentativas - 1, 0), 2);

/** Caminhos guardados no painel (links externos não contam). */
export function arquivosDe(midias: MidiaPostagem[], opcoes: OpcoesPostagem[]) {
  return [...new Set([...midias.map((m) => m.caminho), ...opcoes.map((o) => o.capa?.caminho)].filter((c): c is string => Boolean(c)))];
}

export const arquivosDisponiveis = (c: Conteudo, opcoes: OpcoesPostagem) =>
  !c.arquivos_liberados_em || !arquivosDe(c.midias, [opcoes]).length;

/** Como tentar de novo: aproveitar o que a rede já recebeu, reenviar os arquivos ou pedir outro envio. */
export function planoRepeticao(d: Pick<LinhaDestino, "container_id" | "recebido_em" | "opcoes"> & Partial<Pick<LinhaDestino, "rede" | "publicando_em">>, conteudo: Conteudo): "aproveitar" | "confirmar" | "reenviar" | "sem_arquivo" {
  // Nas redes do Google, o pedido que cria a publicação já saiu e ficou sem confirmação: primeiro pergunta se ela existe.
  if ((d.rede === "youtube" || d.rede === "google_negocio") && d.publicando_em) return "confirmar";
  // O passo seguinte confere o contêiner na rede antes de publicar, então nada sai duas vezes.
  if (d.container_id && d.recebido_em) return "aproveitar";
  return arquivosDisponiveis(conteudo, d.opcoes) ? "reenviar" : "sem_arquivo";
}

/** Situação mostrada na tela atual, que conhece menos estados do que a fila. */
export function statusParaTela(status: StatusDestino, agendadoPara: string, agora = Date.now()) {
  if (status === "vencido") return "erro";
  if (["preparando", "processando", "pronto"].includes(status)) return Date.parse(agendadoPara) > agora ? "agendado" : status === "pronto" ? "processando" : status;
  return status;
}
