/** Módulos de assunto da IA: só o assunto da conversa vai para o Gemini. */
export type AssuntoIa = { nome: string; gatilhos: string; instrucoes: string };

const normalizar = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function palavrasGatilho(gatilhos: string) {
  return gatilhos.split(/[,;\n]/).map((p) => normalizar(p.trim())).filter((p) => p.length >= 2);
}

const limpar = (texto: string) => normalizar(texto).replace(/[^a-z0-9]+/g, " ").trim();
// Variações de plural sem usar prefixos ("entrada" não corresponde a "entradação").
const singular = (palavra: string) => palavra.length > 4
  ? palavra.replace(/oes$/, "ao").replace(/ais$/, "al").replace(/s$/, "")
  : palavra;
const ignoradas = new Set(limpar(
  "voce voces atendente virtual assistente nome jean pode podem deve devem nao nunca sempre " +
  "fazer faca buscar busque resposta respostas conteudo instrucao instrucoes regra regras " +
  "cliente clientes atendimento sobre para pelo pela pelos pelas como quando onde qual quais " +
  "este esta estes estas desse dessa isso isto aquele aquela antes depois apenas somente " +
  "muito mais menos tambem quero queria preciso gostaria saber obrigado obrigada bom dia ola " +
  "tenho tem temos seja sejam sera ser estar estou aqui fora dentro seu sua seus suas uma umas " +
  "todos todas todo toda qualquer informar informe responder responda entender entenda"
).split(" ").map(singular));

const termos = (texto: string) => new Set(limpar(texto).split(" ").map(singular)
  .filter((p) => p.length >= 4 && !ignoradas.has(p) && !/^\d+$/.test(p)));

const grupos = [
  { nomes: ["imovel", "imoveis", "imobiliaria"], relacionados: ["casa", "casas", "apartamento", "apartamentos", "apto", "terreno", "terrenos", "moradia", "sobrado"] },
  { nomes: ["emprestimo", "credito"], relacionados: ["emprestimo", "emprestimos", "credito", "grana", "dinheiro emprestado", "emprestar", "capital de giro"] },
  { nomes: ["simulacao", "simular"], relacionados: ["simulacao", "simular", "quanto fica", "valor da parcela", "valor das parcelas", "calcular parcela", "calcular parcelas"] },
  { nomes: ["locacao", "aluguel"], relacionados: ["alugar", "aluguel", "locacao", "fiador", "inquilino"] },
];

function contem(texto: string, termo: string) {
  const limpo = limpar(termo);
  return !!limpo && texto.includes(` ${limpo} `);
}

function pontuar(texto: string, a: AssuntoIa, exclusivos: Set<string>) {
  const t = ` ${limpar(texto)} `;
  let n = a.nome.trim().length >= 3 && contem(t, a.nome) ? 4 : 0;
  for (const p of palavrasGatilho(a.gatilhos)) {
    if (contem(t, p)) n += 4;
  }
  // Sinônimos vêm do nome/gatilhos, não das regras de comportamento repetidas.
  const identidade = ` ${limpar(`${a.nome} ${a.gatilhos}`)} `;
  for (const grupo of grupos) {
    if (!grupo.nomes.some((p) => contem(identidade, p))) continue;
    for (const p of grupo.relacionados) {
      if (contem(t, p)) n += p.includes(" ") ? 8 : 3;
    }
  }
  for (const p of termos(texto)) {
    if (exclusivos.has(p)) n++;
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
  // Extrai em memória, também para assuntos já salvos sem gatilhos. Não altera o prompt.
  // Termos compartilhados não distinguem setores e não devem causar ativação.
  const porAssunto = validos.map((a) => termos(a.instrucoes));
  const frequencia = new Map<string, number>();
  for (const lista of porAssunto) {
    for (const p of lista) frequencia.set(p, (frequencia.get(p) ?? 0) + 1);
  }
  const exclusivos = porAssunto.map((lista) => new Set([...lista].filter((p) => frequencia.get(p) === 1)));
  for (let i = mensagensCliente.length - 1; i >= 0; i--) {
    let melhor: AssuntoIa | null = null;
    let max = 0;
    for (const [indice, a] of validos.entries()) {
      const p = pontuar(mensagensCliente[i] ?? "", a, exclusivos[indice] ?? new Set<string>());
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
