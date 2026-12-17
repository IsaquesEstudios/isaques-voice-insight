export const RETORNO_META_ADS = "https://app.omniasyn.com/meta-metricas";
export function validarEstadoMarketing(estado: { userId: string; expira: number; redirectUri: string }, userId: string, agora = Date.now()) {
  if (estado.userId !== userId || estado.expira < agora || estado.expira > agora + 15 * 60_000 || estado.redirectUri !== RETORNO_META_ADS) throw new Error("A autorização expirou ou não pertence a esta conta. Inicie a conexão novamente.");
}
export function erroMarketing(code?: number, status?: number) {
  if (code === 190) return "A autorização da Meta expirou ou foi revogada. Conecte novamente.";
  if ([10, 200, 294].includes(code ?? 0) || status === 403) return "A Meta recusou o acesso. Confira as permissões de anúncios do aplicativo e seu acesso à conta de anúncios.";
  if ([4, 17, 32, 613].includes(code ?? 0) || status === 429) return "A Meta limitou as consultas. Tente novamente mais tarde.";
  if (code === 100) return "A Meta recusou os parâmetros ou o ativo não está disponível para esta autorização.";
  return "A Meta não concluiu a operação. Confira sua conexão e tente novamente.";
}

export function mensagemErroMarketing(erro: unknown) {
  const texto = erro instanceof Error ? erro.message : "Não foi possível consultar a Meta.";
  if (/Unauthorized|authorization header|jwt|session expired/i.test(texto)) return "Sua sessão não está disponível. Entre novamente na Omniasyn para consultar os anúncios.";
  return texto;
}
