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
