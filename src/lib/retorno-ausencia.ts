// Calcula quando o retorno após ausência pode ser enviado: só das 9h às 18h (horário de Brasília, UTC-3).
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Janela de 24h da Meta, contada da última mensagem enviada pelo cliente. */
export const JANELA_MS = 24 * 60 * 60 * 1000;
/** Folga para não tentar um envio que fecharia no meio do caminho. */
const MARGEM_MS = 2 * 60 * 1000;

function fimDaJanela(ultimaCliente: string | Date) {
  const base = typeof ultimaCliente === "string" ? Date.parse(ultimaCliente) : ultimaCliente.getTime();
  return base + JANELA_MS - MARGEM_MS;
}

/** A janela de 24h da Meta continua aberta para enviar agora? */
export function janelaDe24hAberta(ultimaCliente: string | Date, agora: number) {
  return agora < fimDaJanela(ultimaCliente);
}

/** O envio planejado para `quando` ainda acontece dentro da janela de 24h? */
export function dentroDaJanelaDe24h(ultimaCliente: string | Date, quando: number, agora: number) {
  const fim = fimDaJanela(ultimaCliente);
  return agora < fim && quando < fim;
}

/** Com 24h ou mais, a janela da Meta já fechou: o retorno nunca sairia. */
export const RETORNO_MAX_HORAS = 23;

/**
 * Próximo retorno da conversa. Horários que já venceram juntos (os da noite caem todos às 9h) viram um só: o último.
 * Horários menores que um já enviado ficam para trás.
 */
export function proximoRetorno(horas: number[], feitos: number[], referencia: Date, agora: number): number | undefined {
  const restantes = horas.filter((h) => h > Math.max(0, ...feitos)).sort((a, b) => a - b);
  return restantes.filter((h) => horarioRetorno(referencia, h).getTime() <= agora).at(-1) ?? restantes[0];
}

/** Agora é horário de envio? Das 9h até antes das 18h, em Brasília. */
export function emHorarioDeRetorno(agora: number) {
  const h = new Date(agora - OFFSET_MS).getUTCHours();
  return h >= 9 && h < 18;
}

export function horarioRetorno(ultimaMensagem: Date, horas: number): Date {
  const alvo = new Date(ultimaMensagem.getTime() + horas * 3600_000);
  const local = new Date(alvo.getTime() - OFFSET_MS); // relógio de Brasília em campos UTC
  if (emHorarioDeRetorno(alvo.getTime())) return alvo;
  if (local.getUTCHours() >= 18) local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(9, 0, 0, 0);
  return new Date(local.getTime() + OFFSET_MS);
}
