import { MOTIVO_CONCLUIDO, MOTIVO_EQUIPE } from "./recuperacao-regras";
export type MensagemEntrada = {
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
    nfm_reply?: { body?: string; response_json?: string };
  };
  context?: { id?: string; from?: string };
};

/** Texto real digitado ou escolhido pelo cliente, com ou sem citação (context). */
export function textoDaEntrada(m: MensagemEntrada): string | null {
  if (m.type === "text") return m.text?.body ?? "";
  if (m.type === "button") return m.button?.text ?? m.button?.payload ?? "";
  if (m.type === "interactive") {
    const i = m.interactive;
    return i?.button_reply?.title ?? i?.list_reply?.title ?? i?.nfm_reply?.body ?? "";
  }
  return null;
}

/** Tipos que a IA deve responder. Reação, mensagem apagada ou editada não são perguntas do cliente. */
export const TIPOS_IA = ["text", "button", "interactive", "audio", "image", "sticker", "unsupported", "video", "document"];
export function iaDeveResponder(tipo: string | undefined): boolean {
  return TIPOS_IA.includes(tipo ?? "");
}

/** Regra única: com a IA pausada (equipe, botão, transferência ou conclusão), ela só volta após este tempo sem mensagens. */
export const SILENCIO_IA_MS = 12 * 60 * 60 * 1000;

/**
 * A pausa vence com 12h seguidas sem mensagem de nenhum lado, contadas da última saída ou do momento da pausa, o que for mais recente.
 * Olha todos os intervalos, e não só o último: o cliente pode mandar várias mensagens ao voltar.
 */
export function silencioCumprido(inicios: (string | null | undefined)[], entradas: string[], agora: number): boolean {
  const validos = inicios.map((v) => Date.parse(v ?? "")).filter((t) => !Number.isNaN(t));
  if (!validos.length) return true;
  let anterior = Math.max(...validos);
  const tempos = entradas.map((v) => Date.parse(v)).filter((t) => t > anterior).sort((a, b) => a - b);
  for (const t of [...tempos, agora]) {
    if (t - anterior >= SILENCIO_IA_MS) return true;
    anterior = t;
  }
  return false;
}

/** Escolha feita no botão do painel, sem marca de pausa temporária nem de transferência antiga. */
export function controlePainel(manual: boolean) {
  return { manual_takeover: manual, redirecionado_em: null, redirecionado_motivo: null };
}

export type ControleAtual = { manual_takeover?: boolean | null; redirecionado_em?: string | null; redirecionado_motivo?: string | null };

/**
 * O que gravar quando a equipe responde; null mantém o controle como está.
 * IA ativa ou atendimento concluído pela IA: a equipe assumiu, e a IA só volta após 12h de silêncio.
 * Pausa do botão e transferência continuam como estão: a IA já está parada, e o prazo recomeça a cada mensagem.
 */
export function pausaPelaEquipe(atual: ControleAtual | null | undefined) {
  const concluido = Boolean(atual?.redirecionado_em) && atual?.redirecionado_motivo === MOTIVO_CONCLUIDO;
  if (atual?.manual_takeover && !concluido) return null;
  return { manual_takeover: true, redirecionado_em: null, redirecionado_motivo: MOTIVO_EQUIPE } as const;
}

/** Tamanho mínimo da mensagem de finalização: um texto curto demais apareceria em conversas comuns. */
export const FINALIZACAO_MIN = 15;

/** Compara textos sem depender de acento, maiúscula, emoji, pontuação ou espaço. */
export function normalizarFinalizacao(texto: string | null | undefined): string {
  return (texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** A mensagem finaliza o atendimento? Vale a configurada no assistente e a padrão do botão Finalizar. */
export function ehFinalizacao(texto: string | null | undefined, configurada?: string | null): boolean {
  const t = normalizarFinalizacao(texto);
  if (t === "atendimento encerrado" || t.startsWith("atendimento encerrado voce foi atendido")) return true;
  const c = normalizarFinalizacao(configurada);
  return c.length >= FINALIZACAO_MIN && ` ${t} `.includes(` ${c} `);
}
