// Regras da lista de leads em CSV usada nas campanhas de ligação:
// descobre os campos do arquivo, monta os leads e preenche [campo] no prompt.

export type LeadCsv = { nome: string; telefone: string; campos: Record<string, string> };

export const LIMITE_CAMPOS_CSV = 30;
export const LIMITE_VALOR_CAMPO = 500;

const COLUNAS_TELEFONE = ["telefone", "phone", "numero", "número", "celular", "whatsapp", "fone", "tel", "mobile"];
const COLUNAS_NOME = ["nome", "name", "cliente", "contato", "lead"];
const E164 = /^\+[1-9]\d{7,14}$/;
const MARCADOR = /\[([^\[\]\n]{1,60})\]/g;

/** Nome de coluna usado dentro dos colchetes: minúsculo, sem espaços nem colchetes. */
export function normalizarCampo(cabecalho: string): string {
  return cabecalho.trim().toLowerCase().replace(/[\[\]]/g, "").replace(/\s+/g, "_").slice(0, 60);
}

export function normalizarTelefone(valor: string): string {
  const limpo = valor.replace(/[^\d+]/g, "");
  if (limpo.startsWith("+")) return limpo;
  if (limpo.startsWith("55") && limpo.length >= 12) return `+${limpo}`;
  if (limpo.length >= 10 && limpo.length <= 11) return `+55${limpo}`;
  return limpo ? `+${limpo}` : "";
}

function acharColuna(campos: string[], candidatas: string[]): string | null {
  return campos.find((c) => candidatas.includes(c)) ?? campos.find((c) => candidatas.some((n) => c.includes(n))) ?? null;
}

/** Campos do arquivo, na ordem das colunas, sem vazios nem repetidos. */
export function detectarCampos(cabecalhos: string[]): string[] {
  const vistos = new Set<string>();
  for (const bruto of cabecalhos) {
    const campo = normalizarCampo(bruto);
    if (campo) vistos.add(campo);
  }
  return [...vistos].slice(0, LIMITE_CAMPOS_CSV);
}

export function lerLeads(cabecalhos: string[], linhas: Record<string, string | undefined>[]) {
  const campos = detectarCampos(cabecalhos);
  const colunaTelefone = acharColuna(campos, COLUNAS_TELEFONE);
  const colunaNome = acharColuna(campos, COLUNAS_NOME);
  const leads: LeadCsv[] = [];
  const vistos = new Set<string>();
  let ignorados = 0;
  if (!colunaTelefone) return { campos, colunaTelefone, colunaNome, leads, ignorados: linhas.length };

  for (const linha of linhas) {
    const valores: Record<string, string> = {};
    for (const [chave, valor] of Object.entries(linha)) {
      const campo = normalizarCampo(chave);
      if (campos.includes(campo)) valores[campo] = String(valor ?? "").trim().slice(0, LIMITE_VALOR_CAMPO);
    }
    const telefone = normalizarTelefone(valores[colunaTelefone] ?? "");
    if (!E164.test(telefone) || vistos.has(telefone)) {
      ignorados += 1;
      continue;
    }
    vistos.add(telefone);
    valores[colunaTelefone] = telefone;
    const nome = (colunaNome ? valores[colunaNome] : "") || telefone;
    leads.push({ nome, telefone, campos: valores });
  }
  return { campos, colunaTelefone, colunaNome, leads, ignorados };
}

export type PartePrompt = { texto: string; campo: string | null; existe: boolean };

/** Divide o prompt em texto comum e marcadores [campo], para colorir na tela. */
export function partesPrompt(prompt: string, campos: string[]): PartePrompt[] {
  const partes: PartePrompt[] = [];
  let fim = 0;
  for (const achado of prompt.matchAll(MARCADOR)) {
    const inicio = achado.index ?? 0;
    if (inicio > fim) partes.push({ texto: prompt.slice(fim, inicio), campo: null, existe: false });
    const campo = normalizarCampo(achado[1] ?? "");
    partes.push({ texto: achado[0], campo, existe: campos.includes(campo) });
    fim = inicio + achado[0].length;
  }
  if (fim < prompt.length) partes.push({ texto: prompt.slice(fim), campo: null, existe: false });
  return partes;
}

/** Marcadores do prompt que não existem na lista enviada. */
export function camposDesconhecidos(prompt: string, campos: string[]): string[] {
  return [...new Set(partesPrompt(prompt, campos).filter((p) => p.campo && !p.existe).map((p) => p.campo as string))];
}

/** Troca cada [campo] pelo valor do lead; marcador desconhecido fica como está. */
export function preencherPrompt(prompt: string, valores: Record<string, string>): string {
  return prompt.replace(MARCADOR, (inteiro, nome: string) => {
    const campo = normalizarCampo(nome);
    return Object.hasOwn(valores, campo) ? (valores[campo] ?? "") : inteiro;
  });
}
