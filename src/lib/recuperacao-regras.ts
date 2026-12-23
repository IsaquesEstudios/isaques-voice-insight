/** Regras da verificação automática de conversas sem resposta. */
export const MIN_ESPERA_MS = 2 * 60 * 1000;
export const JANELA_MS = 24 * 60 * 60 * 1000;
export const PROCESSANDO_MAX_MS = 5 * 60 * 1000;

export type Situacao = {
  agora: number;
  entradaEm: string;
  tipo?: string | null;
  run?: { status: string; updatedAt?: string | null; errorMessage?: string | null } | null;
  controle?: {
    manual?: boolean | null;
  } | null;
  /** A pausa da IA já venceu (12h sem mensagens). */
  silencioCumprido?: boolean;
  fluxoAtivo?: boolean;
  temAgente: boolean;
  temChave: boolean;
};

/** Marca da pausa temporária criada quando a equipe responde, pelo celular ou pelo painel. */
export const MOTIVO_EQUIPE = "celular";
export const MOTIVO_CONCLUIDO = "Atendimento concluído (lead qualificado)";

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

  // IA pausada por qualquer motivo: só volta depois de 12h sem mensagens.
  if (s.controle?.manual && !s.silencioCumprido) return { ok: false, motivo: "IA pausada" };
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
