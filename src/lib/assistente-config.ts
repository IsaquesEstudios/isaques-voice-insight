import { normalizarAssuntos } from "./assuntos-ia";

/** Idiomas do agente; valem no WhatsApp e no telefone. */
export const IDIOMAS: Record<string, string> = {
  "pt-BR": "português do Brasil",
  en: "inglês",
  es: "espanhol",
  fr: "francês",
  it: "italiano",
  de: "alemão",
};
export const idiomaDoAgente = (valor: unknown) => (typeof valor === "string" && Object.hasOwn(IDIOMAS, valor) ? valor : "pt-BR");

export const TEMPERATURA_PADRAO = 0.7;

export function normalizarTemperatura(valor: unknown): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 && valor <= 1
    ? valor : TEMPERATURA_PADRAO;
}

/** Mantém o conteúdo legado integral, sem selecionar apenas um assunto. */
export function promptUnificado(agente: {
  knowledge?: string | null;
  quando_redirecionar?: string | null;
  assuntos?: unknown;
}): string {
  const partes = [agente.knowledge ?? ""];
  for (const assunto of normalizarAssuntos(agente.assuntos)) {
    partes.push(`INSTRUÇÕES — ${assunto.nome}\n${assunto.instrucoes}`);
    if (assunto.gatilhos) partes.push(`Contexto de aplicação: ${assunto.gatilhos}`);
  }
  if (agente.quando_redirecionar?.trim()) {
    partes.push(`QUANDO TRANSFERIR PARA ATENDENTE\n${agente.quando_redirecionar}`);
  }
  return partes.filter(Boolean).join("\n\n");
}