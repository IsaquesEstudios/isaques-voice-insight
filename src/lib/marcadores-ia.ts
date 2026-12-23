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

const ALVO = "(?:human[ao]|pessoa(?!\\s+(?:f[ií]sica|jur[ií]dica|idosa))|atendente|consultora?|algu[eé]m de verdade|gente de verdade|corretora?)(?![\\p{L}\\p{N}])(?!\\s+(?:virtual|autom[aá]tic[ao]|de ia))";
// "Vou falar com o corretor" e "conversar com meu consultor" falam de outra pessoa, não pedem transferência.
const PEDIDO_HUMANO = new RegExp(
  `(?<!(?:vou|vamos|irei|fui|estou|t[oô]|depois de)\\s+)(?<![\\p{L}\\p{N}])(?:falar|conversar|passa|passar|chama|chamar|transfer\\p{L}*)(?![\\p{L}\\p{N}])(?![^.!?\\n]{0,30}\\s(?:meu|minha|sobre)\\s)[^.!?\\n]{0,30}(?<![\\p{L}\\p{N}])${ALVO}`, "iu");
const QUER_HUMANO = new RegExp(`(?<![\\p{L}\\p{N}])(?:quero|queria|prefiro)\\s+(?:uma?\\s+)?(?:atendente|human[ao])(?![\\p{L}\\p{N}])(?!\\s+(?:virtual|autom[aá]tic[ao]|de ia|para|pra|n[oa])(?![\\p{L}\\p{N}]))`, "iu");
const ATENDIMENTO_HUMANO = /(?<![\p{L}\p{N}])atendimento\s+(?:humano|(?:com|por)\s+(?:uma?\s+)?(?:atendente|human[ao]|pessoa))(?![\p{L}\p{N}])/iu;
const NEGACAO = /(?<![\p{L}\p{N}])n[aã]o\s+(?:quero|queria|preciso|precisa|gostaria)(?![\p{L}\p{N}])/iu;

export function pediuHumano(mensagem: string): boolean {
  const m = mensagem.normalize("NFC").trim();
  if (/^(atendente|humano|pessoa)\s*[!.?]*$/i.test(m)) return true;
  // Por trecho: em "não quero robô, quero um atendente", a negação vale só para o robô.
  return m.split(/[,;.!?\n]|\smas\s/i).some((trecho) =>
    !NEGACAO.test(trecho) && [PEDIDO_HUMANO, QUER_HUMANO, ATENDIMENTO_HUMANO].some((r) => r.test(trecho)));
}
