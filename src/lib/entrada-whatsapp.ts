import { MOTIVO_CONCLUIDO } from "./recuperacao-regras";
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

/** Tipos que a IA deve responder. */
export function iaDeveResponder(tipo: string | undefined): boolean {
  return ["text", "button", "interactive", "audio", "image", "sticker", "unsupported", "video", "document"].includes(tipo ?? "");
}

/** Modo manual vindo do celular expira depois deste tempo sem nova mensagem humana. */
export const MANUAL_CELULAR_MS = 24 * 60 * 60 * 1000;

export function manualExpirado(ultimaHumanaIso: string | null | undefined, agora: number): boolean {
  const t = Date.parse(ultimaHumanaIso ?? "");
  if (Number.isNaN(t)) return true;
  return agora - t > MANUAL_CELULAR_MS;
}

/** Escolha feita no painel: vale até o usuário mudar, sem marca de celular nem de transferência antiga. */
export function controlePainel(manual: boolean) {
  return { manual_takeover: manual, redirecionado_em: null, redirecionado_motivo: null };
}

/** Mensagem pelo celular só cria a pausa temporária quando a IA ainda estava ativa; pausa já existente não vira temporária. */
export function celularPodePausar(atual: { manual_takeover?: boolean | null } | null | undefined): boolean {
  return !atual?.manual_takeover;
}

export type ControleAtual = { manual_takeover?: boolean | null; redirecionado_em?: string | null; redirecionado_motivo?: string | null };

/**
 * O que gravar quando a equipe responde pelo celular; null mantém o controle como está.
 * IA ativa ou atendimento concluído pela IA: a equipe assumiu, e a IA só volta 24h depois da última resposta dela.
 * Pausa do painel e transferência para atendente não mudam.
 */
export function pausaPeloCelular(atual: ControleAtual | null | undefined) {
  const concluido = Boolean(atual?.redirecionado_em) && atual?.redirecionado_motivo === MOTIVO_CONCLUIDO;
  if (!celularPodePausar(atual) && !concluido) return null;
  return { manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular" } as const;
}
