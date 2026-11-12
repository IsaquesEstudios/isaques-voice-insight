/** Estimativa de custo da divisão de prompt em assuntos com Gemini 3.1 Pro (chave Gemini do próprio cliente). */
export const MODELO_DIVISAO = "gemini-3.1-pro-preview";
export const MODELO_DIVISAO_RESERVA = "gemini-3.5-flash-lite";
export const PRECO_ENTRADA_USD_POR_MILHAO = 2;
export const PRECO_SAIDA_USD_POR_MILHAO = 12;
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

/** Repete as regras globais em cada mentalidade sem misturar os conteúdos dos setores. */
export function preservarComportamentoDivisao(resultado: unknown) {
  if (!resultado || typeof resultado !== "object") throw new Error("Divisão inválida.");
  const r = resultado as Record<string, unknown>;
  if (typeof r.comportamento !== "string" || typeof r.geral !== "string" || !Array.isArray(r.assuntos) || r.assuntos.length > 20) {
    throw new Error("Divisão inválida.");
  }
  const comportamento = r.comportamento.trim();
  const combinar = (texto: string, limite: number) => {
    const completo = [comportamento, texto.trim()].filter(Boolean).join("\n\n");
    // Nunca cortar regras ou roteiros silenciosamente para caber no campo.
    if (completo.length > limite) throw new Error("Divisão excede o tamanho permitido.");
    return completo;
  };
  const geral = combinar(r.geral, 60000);
  const assuntos = r.assuntos.map((valor: unknown) => {
    if (!valor || typeof valor !== "object") throw new Error("Assunto inválido.");
    const a = valor as Record<string, unknown>;
    if (typeof a.nome !== "string" || !a.nome.trim() || a.nome.trim().length > 80 || typeof a.gatilhos !== "string" || a.gatilhos.trim().length > 500 || typeof a.instrucoes !== "string" || !a.instrucoes.trim()) {
      throw new Error("Assunto inválido.");
    }
    return { nome: a.nome.trim(), gatilhos: a.gatilhos.trim(), instrucoes: combinar(a.instrucoes, 20000) };
  });
  if (!geral && !assuntos.length) throw new Error("Divisão vazia.");
  return { geral, assuntos };
}
