/** Leitura tolerante dos marcadores de controle da IA ([...] ou [[...]]) e do pedido de humano. */
const REDIR = /\[{1,2}\s*REDIRECION(?:AR|AMENTO)\s*:?\s*([^\]]*)\]{1,2}/i;
const CONCL = /\[{1,2}\s*CONCLU[IÍ]DO\s*\]{1,2}/gi;
const QUALQUER = /\[{1,2}\s*(?:REDIRECION(?:AR|AMENTO)|CONCLU[IÍ]DO|TRANSFERIR|HUMANO|PROPOR_REUNI[AÃ]O|CONFIRMAR_REUNI[AÃ]O)\b[^\]]*\]{1,2}/gi;

export function lerMarcadores(texto: string): { redirecionar: string | null; concluido: boolean; limpo: string } {
  const r = texto.match(REDIR);
  const redirecionar = r ? (r[1] ?? "").trim().slice(0, 200) || "Precisa de atendimento humano" : null;
  const concluido = !redirecionar && new RegExp(CONCL.source, "i").test(texto);
  const limpo = texto.replace(QUALQUER, "").replace(/\n{3,}/g, "\n\n").trim();
  return { redirecionar, concluido, limpo };
}

const PEDIDO_HUMANO =
  /\b(falar|conversar|atendimento|passa|passar|chama|chamar|transfer\w*)\b[^.!?\n]{0,30}\b(humano|human[ao]|pessoa|atendente|consultor[a]?|algu[eé]m de verdade|gente de verdade|corretor[a]?)\b/i;

export function pediuHumano(mensagem: string): boolean {
  const m = mensagem.normalize("NFC").trim();
  if (!m) return false;
  if (/^\s*(atendente|humano|pessoa)\s*[!.?]*$/i.test(m)) return true;
  return PEDIDO_HUMANO.test(m) && !/\b(n[aã]o)\s+(quero|preciso)\b/i.test(m);
}
