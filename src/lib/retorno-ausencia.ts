// Calcula quando o retorno após ausência pode ser enviado: só das 9h às 18h (horário de Brasília, UTC-3).
const OFFSET_MS = 3 * 60 * 60 * 1000;

export function horarioRetorno(ultimaMensagem: Date, horas: number): Date {
  const alvo = new Date(ultimaMensagem.getTime() + horas * 3600_000);
  const local = new Date(alvo.getTime() - OFFSET_MS); // relógio de Brasília em campos UTC
  const h = local.getUTCHours() + local.getUTCMinutes() / 60;
  if (h >= 9 && h < 18) return alvo;
  if (h >= 18) local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(9, 0, 0, 0);
  return new Date(local.getTime() + OFFSET_MS);
}
