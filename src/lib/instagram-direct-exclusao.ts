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