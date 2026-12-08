type ConversaExcluivel = { id: string; msgs: ReadonlyArray<{ id?: string }> };
export type ExclusoesDirect = Record<string, string>;

export function marcadorConversaDirect(conversa: ConversaExcluivel): string | null {
  return conversa.msgs.at(-1)?.id || null;
}

export function conversaDirectVisivel(conversa: ConversaExcluivel, exclusoes: ExclusoesDirect): boolean {
  const marcador = marcadorConversaDirect(conversa);
  return !marcador || exclusoes[conversa.id] !== marcador;
}

export function lerExclusoesDirect(valor: string | null): ExclusoesDirect {
  try {
    const dados: unknown = JSON.parse(valor ?? "{}");
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) return {};
    return Object.fromEntries(Object.entries(dados).filter(([, marcador]) => typeof marcador === "string"));
  } catch { return {}; }
}
/**
 * Mensagens que continuam visíveis depois de excluir a conversa: só as posteriores
 * à última mensagem no momento da exclusão. Retorna null quando não sobra nenhuma.
 */
export function mensagensVisiveisDirect<T extends ConversaExcluivel>(conversa: T, exclusoes: ExclusoesDirect): T["msgs"] | null {
  const marcador = exclusoes[conversa.id];
  if (!marcador) return conversa.msgs;
  const indice = conversa.msgs.findIndex((m) => m.id === marcador);
  if (indice === -1) return conversa.msgs.length ? conversa.msgs : null;
  const restantes = conversa.msgs.slice(indice + 1);
  return restantes.length ? restantes : null;
}

/**
 * Histórico que a IA pode ler depois de excluir a conversa: só mensagens posteriores ao horário de corte.
 * Sem corte (ou corte inválido), o histórico segue inteiro.
 */
export function historicoAposCorte<T extends { created_time: string }>(msgs: ReadonlyArray<T>, corte: string | null | undefined): T[] {
  const limite = corte ? Date.parse(corte) : NaN;
  if (Number.isNaN(limite)) return [...msgs];
  return msgs.filter((m) => Date.parse(m.created_time) > limite);
}
