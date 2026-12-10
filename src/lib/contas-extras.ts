import { PLANO_PADRAO, PRECOS_EXTRAS, VALOR_NUMERO_EXTRA, VALOR_CONTA_INSTAGRAM_EXTRA } from "./planos";

export type CanalExtra = keyof typeof PRECOS_EXTRAS;
type ItemAssinatura = { id: string; quantity?: number | null; price: { id: string; lookup_key?: string | null; unit_amount?: number | null; currency?: string; recurring?: { interval: string; interval_count: number } | null } };
export function resumoItensExtras(items: ItemAssinatura[], status: string) {
  const ativa = status === "active" || status === "trialing";
  const quantidade = (canal: CanalExtra) => ativa ? items.filter((i) => i.price.lookup_key === PRECOS_EXTRAS[canal]).reduce((n, i) => n + (i.quantity ?? 0), 0) : 0;
  return { whatsapp: quantidade("whatsapp"), instagram: quantidade("instagram"),
    mensalCentavos: items.reduce((n, i) => n + (i.price.unit_amount ?? 0) * (i.quantity ?? 1), 0),
    base: items.find((i) => i.price.lookup_key === PLANO_PADRAO) ?? null };
}
export function limiteContasExtras(extras: number) { return 1 + Math.max(0, Math.floor(extras)); }
export function selecionarContasPermitidas(existentes: string[], candidatas: string[], limite: number) {
  const atuais = new Set(existentes);
  let vagas = Math.max(0, limite - atuais.size);
  return [...new Set(candidatas)].filter((id) => atuais.has(id) || (vagas-- > 0));
}
export function valorExtraCentavos(canal: CanalExtra) { return (canal === "instagram" ? VALOR_CONTA_INSTAGRAM_EXTRA : VALOR_NUMERO_EXTRA) * 100; }
export function valorMensalComExtra(atualCentavos: number, canal: CanalExtra = "whatsapp") { return atualCentavos + valorExtraCentavos(canal); }
export function moedaExtra(centavos: number) { return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }