/** Estimativa de custo da divisão de prompt em assuntos com Gemini 4 Carbon (chave Gemini do próprio cliente). */
export const MODELO_DIVISAO = "gemini-4-carbon";
export const MODELO_DIVISAO_RESERVA = "gemini-4-argon";
export const PRECO_ENTRADA_USD_POR_MILHAO = 4;
export const PRECO_SAIDA_USD_POR_MILHAO = 20;
export const COTACAO_DOLAR = 5.8;

/** ~4 caracteres por token em português; instrução fixa do sistema ~800 tokens. */
export function estimarCustoDivisao(caracteres: number) {
  const entrada = Math.ceil(Math.max(0, caracteres) / 4) + 800;
  // Saída: o prompt reescrito em JSON + raciocínio interno do modelo.
  const saidaMin = Math.ceil(entrada * 0.9) + 2000;
  const saidaMax = Math.ceil(entrada * 1.3) + 8000;
  const custo = (saida: number) =>
    ((entrada * PRECO_ENTRADA_USD_POR_MILHAO + saida * PRECO_SAIDA_USD_POR_MILHAO) / 1_000_000) * COTACAO_DOLAR;
  return { tokensEntrada: entrada, minimoReais: custo(saidaMin), maximoReais: custo(saidaMax) };
}

export const formatarReais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
