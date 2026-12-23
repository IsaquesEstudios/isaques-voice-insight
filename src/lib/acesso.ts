import { PRECOS_EXTRAS } from "./planos";

// Regra única de quem pode usar o painel: assinatura paga válida ou cortesia registrada no banco.

/** Contas criadas até este momento recebem cortesia automática (uma única vez). */
export const CORTE_CONTAS_ANTIGAS = "2026-12-16T16:10:00.000Z";
export const PREFIXO_CORTESIA = "cortesia:";
export const PLANO_CORTESIA = "cortesia";

export type TipoAcesso = "pago" | "cortesia";
export type LinhaAcesso = {
  status: string;
  current_period_end: string | null;
  environment: string;
  stripe_subscription_id: string;
  price_id?: string | null;
};

/** Os adicionais (número ou conta extra) não liberam o painel sozinhos. */
const SO_ADICIONAL = new Set<string>(Object.values(PRECOS_EXTRAS));

/** Situações da assinatura que mantêm o acesso (cancelada vale até o fim do período pago). */
export function statusLibera(status: string, fimPeriodo: string | null, agora = Date.now()) {
  const fim = fimPeriodo ? new Date(fimPeriodo).getTime() : null;
  if (["active", "trialing", "past_due"].includes(status)) return fim === null || fim > agora;
  if (status === "canceled") return fim !== null && fim > agora;
  return false;
}

export function ehCortesia(linha: Pick<LinhaAcesso, "stripe_subscription_id">) {
  return linha.stripe_subscription_id.startsWith(PREFIXO_CORTESIA);
}

/** Conta que já passou pelo pagamento real (checkout abandonado e ambiente de teste não contam). */
export function jaAssinou(linhas: Pick<LinhaAcesso, "status" | "environment" | "stripe_subscription_id">[]) {
  return linhas.some((l) => !ehCortesia(l) && l.environment !== "sandbox" && !l.status.startsWith("incomplete"));
}

/** Assinatura paga só vale no ambiente de cobrança em uso; cortesia só vale para quem nunca assinou. */
export function avaliarAcesso(linhas: LinhaAcesso[], ambiente: string, agora = Date.now()): TipoAcesso | null {
  const validas = linhas.filter((l) => statusLibera(l.status, l.current_period_end, agora));
  if (validas.some((l) => !ehCortesia(l) && l.environment === ambiente && !SO_ADICIONAL.has(l.price_id ?? ""))) return "pago";
  if (validas.some(ehCortesia) && !jaAssinou(linhas)) return "cortesia";
  return null;
}

/** Cortesia automática: só para conta antiga que nunca assinou nem teve cortesia (uma revogada não volta). */
export function podeReceberCortesia(linhas: LinhaAcesso[], criadaEm: string | null | undefined) {
  if (!criadaEm || linhas.some(ehCortesia) || jaAssinou(linhas)) return false;
  const criada = new Date(criadaEm).getTime();
  return Number.isFinite(criada) && criada <= new Date(CORTE_CONTAS_ANTIGAS).getTime();
}

export const MENSAGEM_SEM_ACESSO = "Assinatura necessária: assine o Plano Omniasyn em Cobrança para usar esta função.";
