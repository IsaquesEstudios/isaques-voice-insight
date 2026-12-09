/** Links de sala são dados, nunca chamadas de rede feitas pelo servidor. */
export function normalizarLinkReuniao(valor: unknown): string {
  if (typeof valor !== "string" || !valor.trim()) return "";
  try {
    const url = new URL(valor.trim());
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return "";
    return url.href;
  } catch { return ""; }
}

export function linkNaDescricao(descricao: string | null | undefined): string {
  return normalizarLinkReuniao(/^Link da reunião: (\S+)$/m.exec(descricao ?? "")?.[1]);
}

export function confirmarComLink(resposta: string, link: string): string {
  const valido = normalizarLinkReuniao(link);
  return valido && !resposta.includes(valido) ? `${resposta}\n\nLink da reunião: ${valido}` : resposta;
}

export function avisoSalaReuniao(googleConectado: boolean, eventos: { id: string; descricao: string | null }[]) {
  if (googleConectado || !eventos.length) return null;
  const semLink = eventos.filter((evento) => !linkNaDescricao(evento.descricao)).length;
  return { id: `reuniao-sala-${eventos[0]?.id}-${semLink}`, semLink, total: eventos.length };
}