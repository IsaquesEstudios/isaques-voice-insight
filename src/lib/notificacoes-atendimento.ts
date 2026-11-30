/** Regras puras das notificações de fim de atendimento (WhatsApp e e-mail). */

export const MAX_DESTINOS = 10;

/** Número de WhatsApp: só dígitos, com DDI (ex.: 5511999999999). */
export function normalizarNumero(valor: string): string | null {
  const d = valor.replace(/\D/g, "");
  if (d.length < 10 || d.length > 15) return null;
  return d.length <= 11 ? `55${d}` : d;
}

export function emailValido(valor: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
}

/** Atendimento completo: todos os campos do script foram preenchidos. */
export function atendimentoCompleto(campos: string[], dados: Record<string, string> | null | undefined): boolean {
  const lista = campos.map((c) => c.trim()).filter(Boolean);
  if (!lista.length) return false;
  return lista.every((c) => typeof dados?.[c] === "string" && dados[c].trim() !== "");
}

export type TipoNotificacao = "completo" | "transbordo";

export function montarMensagem(input: {
  tipo: TipoNotificacao;
  agente: string;
  clienteNome: string | null;
  clienteTelefone: string;
  dados?: Record<string, string>;
  resumo?: string;
}): { assunto: string; texto: string } {
  const quem = input.clienteNome?.trim() || "Cliente";
  const tel = `+${input.clienteTelefone}`;
  if (input.tipo === "completo") {
    const linhas = Object.entries(input.dados ?? {})
      .filter(([, v]) => v?.trim())
      .map(([k, v]) => `• ${k}: ${v}`);
    return {
      assunto: `Atendimento concluído: ${quem}`,
      texto: [`✅ *Atendimento concluído pelo ${input.agente}*`, "", `Cliente: ${quem}`, `Telefone: ${tel}`, "", "*Dados coletados:*", ...linhas].join("\n"),
    };
  }
  return {
    assunto: `Cliente precisa de atendimento humano: ${quem}`,
    texto: [`⚠️ *${quem} precisa de atendimento humano*`, "", `Telefone: ${tel}`, `Atendente: ${input.agente}`, "", "*O que aconteceu:*", input.resumo?.trim() || "O cliente pediu para falar com uma pessoa."].join("\n"),
  };
}

/* ---- Modelo de notificação aprovado pela Meta (envio a qualquer hora) ---- */

export const MODELO_NOTIFICACAO_NOME = "omniasyn_notificacao_atendimento";
export const MODELO_NOTIFICACAO_IDIOMA = "pt_BR";
export const MODELO_NOTIFICACAO_CORPO =
  "🔔 *Notificação de Atendimento — Omniasyn*\n\n*Cliente:* {{1}}\n*Telefone:* {{2}}\n*Detalhes:*\n{{3}}\n\nMensagem automática do seu assistente virtual.";
export const LIMITE_DETALHES = 950;

/** A Meta não aceita quebras de linha nem espaços longos dentro das variáveis. */
export function limparVariavel(texto: string): string {
  return texto.replace(/[\r\n\t]+/g, " | ").replace(/ {4,}/g, "   ").replace(/( \| )+/g, " | ").trim();
}

export function detalhesNotificacao(input: { tipo: TipoNotificacao; agente: string; dados?: Record<string, string>; resumo?: string }): string {
  if (input.tipo === "completo") {
    const itens = Object.entries(input.dados ?? {}).filter(([, v]) => v?.trim()).map(([k, v]) => `${k}: ${v.trim()}`);
    const extra = input.resumo?.trim() ? (itens.length ? ` | ${input.resumo.trim()}` : input.resumo.trim()) : "";
    return limparVariavel(`Atendimento concluído pelo ${input.agente}. ${itens.join(" | ")}${extra}`);
  }
  return limparVariavel(`Precisa de atendimento humano (${input.agente}). ${input.resumo?.trim() || "O cliente pediu para falar com uma pessoa."}`);
}

/** Divide os detalhes em partes de até LIMITE_DETALHES, cortando em espaço quando possível. */
export function dividirDetalhes(texto: string, limite = LIMITE_DETALHES): string[] {
  if (texto.length <= limite) return [texto];
  const partes: string[] = [];
  let resto = texto;
  const reserva = 12; // espaço para "(Parte 1/2) "
  while (resto.length > 0) {
    if (resto.length <= limite - reserva) { partes.push(resto); break; }
    let corte = resto.lastIndexOf(" ", limite - reserva);
    if (corte < (limite - reserva) / 2) corte = limite - reserva;
    partes.push(resto.slice(0, corte).trim());
    resto = resto.slice(corte).trim();
  }
  return partes.map((p, i) => `(Parte ${i + 1}/${partes.length}) ${p}`);
}

/* ---- Dados finais exatos (sem resumir) ---- */

const LINHA_DADO = /^\s*(?:[-•*]|\d+[.)])?\s*([^:\n]{1,60}?)\s*:\s*(\S.*)$/;

/** Extrai as linhas "Campo: valor" de uma mensagem, exatamente como foram escritas. */
export function linhasDeDados(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.replace(/\*/g, "").trim())
    .map((l) => LINHA_DADO.exec(l))
    .filter((m): m is RegExpExecArray => !!m && !/^https?$/i.test(m[1]))
    .map((m) => `${m[1].trim()}: ${m[2].trim()}`);
}

/**
 * Procura, nas últimas mensagens do atendente, o bloco final de dados coletados
 * (qualquer segmento) e devolve todas as linhas sem alteração. Null se não houver.
 */
export function dadosFinaisDoAtendente(historico: { direcao: string; texto: string | null }[], minimo = 3): string[] | null {
  const saidas = historico.filter((m) => m.direcao === "saida" && m.texto?.trim()).slice(-3).reverse();
  for (const m of saidas) {
    const linhas = linhasDeDados(m.texto ?? "");
    if (linhas.length >= minimo) return linhas;
  }
  return null;
}

/** Valor de um campo de nome nos dados finais, ignorando "Não informado". */
export function nomeDosDados(linhas: string[]): string | null {
  for (const l of linhas) {
    const [campo, ...resto] = l.split(":");
    const valor = resto.join(":").trim();
    if (/^nome( completo)?( do cliente)?$/i.test(campo.trim()) && valor && !/^n[ãa]o informad/i.test(valor)) return valor;
  }
  return null;
}
