const FUSO_MS = 3 * 3600_000; // Horário de Brasília (sem horário de verão).
const DIA_MS = 86_400_000;

/** Semana fechada mais recente: de segunda 00:00 até a segunda seguinte, no horário de Brasília. */
export function semanaPassada(agora = new Date()) {
  const local = new Date(agora.getTime() - FUSO_MS);
  const diasDesdeSegunda = (local.getUTCDay() + 6) % 7;
  const segunda = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - diasDesdeSegunda * DIA_MS;
  return {
    semana: new Date(segunda - 7 * DIA_MS).toISOString().slice(0, 10),
    inicio: new Date(segunda - 7 * DIA_MS + FUSO_MS).toISOString(),
    fim: new Date(segunda + FUSO_MS).toISOString(),
    /** Segunda-feira das 8h às 20h: hora de mandar o resumo. */
    horaDoResumo: diasDesdeSegunda === 0 && local.getUTCHours() >= 8 && local.getUTCHours() < 20,
  };
}

/** "14/12 a 20/12" a partir do primeiro dia da semana. */
export function rotuloSemana(semana: string) {
  const dia = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const de = Date.parse(`${semana}T00:00:00Z`);
  return `${dia(de)} a ${dia(de + 6 * DIA_MS)}`;
}
