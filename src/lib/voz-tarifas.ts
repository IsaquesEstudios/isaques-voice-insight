// Tarifas do plano de voz. Dinheiro em milionésimos de real (R$ 1,00 = 1.000.000), sempre inteiro.
// A cobrança é por minuto iniciado (função voz_custo, no banco).

export const REAL = 1_000_000;
export const HORAS_INCLUSAS = 20;
export const LIMITE_SIMULTANEAS = 2;
/** Valores aceitos na recarga por Pix, em reais. */
export const RECARGA_MINIMA = 20;
export const RECARGA_MAXIMA = 1000;
/** Abaixo disso o painel avisa que o saldo está acabando. */
export const SALDO_BAIXO = 5 * REAL;

export type TipoDestino = "celular" | "fixo";
export type TipoTarifa = TipoDestino | "receber";

/** Número contratado no painel: [dentro das horas incluídas, depois delas]. */
export const TARIFAS: Record<TipoTarifa, readonly [number, number]> = {
  celular: [200_000, 350_000],
  fixo: [120_000, 300_000],
  receber: [100_000, 300_000],
};
/** Linha do próprio cliente: a operadora cobra dele, então o painel só cobra depois das horas incluídas. */
export const TARIFA_LINHA_PROPRIA = [0, 150_000] as const;

/** Número fixo comprado no painel, por mês. */
export const MENSALIDADE_NUMERO = 29 * REAL;

/** Só telefones do Brasil. Internacionais e números especiais (0800, 0300, 190…) devolvem null. */
export function classificarNumero(telefone: string): TipoDestino | null {
  const n = telefone.replace(/\D/g, "");
  if (/^55[1-9][1-9]9\d{8}$/.test(n)) return "celular";
  if (/^55[1-9][1-9][2-5]\d{7}$/.test(n)) return "fixo";
  return null;
}

export function precoMinuto(o: { tarifa: TipoTarifa; linhaPropria: boolean; segundosMes: number }) {
  return (o.linhaPropria ? TARIFA_LINHA_PROPRIA : TARIFAS[o.tarifa])[o.segundosMes >= HORAS_INCLUSAS * 3600 ? 1 : 0];
}

export function moedaVoz(valor: number) {
  return (valor / REAL).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function horasTexto(segundos: number) {
  const min = Math.floor(segundos / 60);
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}
