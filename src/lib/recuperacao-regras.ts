/** Regras da verificação automática de conversas sem resposta. */
export const MIN_ESPERA_MS = 2 * 60 * 1000;
export const JANELA_MS = 24 * 60 * 60 * 1000;
export const PROCESSANDO_MAX_MS = 5 * 60 * 1000;
export const REABRIR_MS = 6 * 60 * 60 * 1000;
/** Pausa por resposta no celular: a IA só volta 24h depois da última resposta da equipe. */
export const PAUSA_CELULAR_MS = 24 * 60 * 60 * 1000;

export type Situacao = {
  agora: number;
  entradaEm: string;
  tipo?: string | null;
  run?: { status: string; updatedAt?: string | null; errorMessage?: string | null } | null;
  controle?: {
    manual?: boolean | null;
    redirecionadoEm?: string | null;
    motivo?: string | null;
  } | null;
  ultimaHumanaEm?: string | null;
  fluxoAtivo?: boolean;
  temAgente: boolean;
  temChave: boolean;
};

export const MOTIVO_CONCLUIDO = "Atendimento concluído (lead qualificado)";
/** Atendimento concluído reabre em 6h; transferido para a equipe, só 24h depois (regra da pausa da IA). */
const esperaReabrir = (motivo?: string | null) => (motivo === MOTIVO_CONCLUIDO ? REABRIR_MS : PAUSA_CELULAR_MS);

export const TAG_RECUPERACAO = "[recuperacao]";

const ms = (v?: string | null) => {
  const t = Date.parse(v ?? "");
  return Number.isNaN(t) ? null : t;
};

export function deveRecuperar(s: Situacao): { ok: boolean; motivo: string } {
  const entrada = ms(s.entradaEm);
  if (entrada === null) return { ok: false, motivo: "sem data" };
  if (s.agora - entrada < MIN_ESPERA_MS) return { ok: false, motivo: "aguardando" };
  if (s.agora - entrada > JANELA_MS) return { ok: false, motivo: "fora da janela de 24h" };
  if (!s.temAgente || !s.temChave) return { ok: false, motivo: "sem assistente ou chave" };
  if (s.fluxoAtivo) return { ok: false, motivo: "fluxo" };

  const run = s.run;
  if (run?.status === "completed") return { ok: false, motivo: "respondida" };
  if (run?.status === "alerta_enviado") return { ok: false, motivo: "alerta já enviado" };
  if (run?.status === "processing") {
    const t = ms(run.updatedAt);
    if (t !== null && s.agora - t < PROCESSANDO_MAX_MS) return { ok: false, motivo: "em andamento" };
  }

  const c = s.controle;
  if (c?.redirecionadoEm) {
    const r = ms(c.redirecionadoEm);
    // Finalizado: volta para a IA 6h depois; com humano: 24h depois.
    if (r === null || entrada - r < esperaReabrir(c.motivo)) return { ok: false, motivo: "finalizada ou com humano" };
  } else if (c?.manual) {
    if (c.motivo !== "celular") return { ok: false, motivo: "pausa manual" };
    const h = ms(s.ultimaHumanaEm);
    if (h !== null && s.agora - h < PAUSA_CELULAR_MS) return { ok: false, motivo: "equipe no celular" };
  }
  return { ok: true, motivo: "recuperar" };
}

/** Segunda falha: já houve uma recuperação e ela falhou. */
export function segundaFalha(run?: Situacao["run"]): boolean {
  return run?.status === "failed" && (run.errorMessage ?? "").startsWith(TAG_RECUPERACAO);
}

/** Erros do Gemini que exigem ação do dono (crédito, cota ou permissão). */
export function erroBloqueante(mensagem: string): boolean {
  return /\b(402|403)\b|quota|cota|cr[ée]dito|billing|permiss|PERMISSION_DENIED|API key not valid|chave inv[áa]lida/i.test(mensagem);
}

/** Finalizado/redirecionado há 6h ou mais, e sem mensagem da equipe nesse tempo: reabre. */
export function podeReabrir(redirecionadoEm: string | null | undefined, ultimaSaidaEm: string | null | undefined, agora: number, motivo?: string | null): boolean {
  const espera = esperaReabrir(motivo);
  const r = ms(redirecionadoEm);
  if (r === null || agora - r < espera) return false;
  const s = ms(ultimaSaidaEm);
  return s === null || agora - s >= espera;
}
