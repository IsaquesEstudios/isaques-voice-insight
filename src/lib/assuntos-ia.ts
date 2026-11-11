/** Módulos de assunto da IA: só o assunto da conversa vai para o Gemini. */
export type AssuntoIa = { nome: string; gatilhos: string; instrucoes: string };

const normalizar = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function palavrasGatilho(gatilhos: string) {
  return gatilhos.split(/[,;\n]/).map((p) => normalizar(p.trim())).filter((p) => p.length >= 2);
}

function pontuar(texto: string, a: AssuntoIa) {
  const t = ` ${normalizar(texto).replace(/[^a-z0-9]+/g, " ")} `;
  const nome = normalizar(a.nome.trim());
  let n = nome.length >= 3 && t.includes(nome) ? 1 : 0;
  for (const p of palavrasGatilho(a.gatilhos)) {
    const limpo = p.replace(/[^a-z0-9]+/g, " ").trim();
    if (limpo && t.includes(` ${limpo}`)) n++;
  }
  return n;
}

/**
 * Escolhe o assunto ativo olhando as mensagens do cliente da mais recente para a mais
 * antiga: o primeiro assunto citado vence (troca de assunto natural). Sem citação, nenhum.
 */
export function escolherAssunto(assuntos: AssuntoIa[], mensagensCliente: string[]): AssuntoIa | null {
  const validos = assuntos.filter((a) => a.nome.trim() && a.instrucoes.trim());
  if (!validos.length) return null;
  for (let i = mensagensCliente.length - 1; i >= 0; i--) {
    let melhor: AssuntoIa | null = null;
    let max = 0;
    for (const a of validos) {
      const p = pontuar(mensagensCliente[i] ?? "", a);
      if (p > max) { max = p; melhor = a; }
    }
    if (melhor) return melhor;
  }
  return null;
}

export function normalizarAssuntos(v: unknown): AssuntoIa[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((a) => ({ nome: String(a?.nome ?? ""), gatilhos: String(a?.gatilhos ?? ""), instrucoes: String(a?.instrucoes ?? "") }))
    .filter((a) => a.nome.trim() || a.instrucoes.trim());
}
