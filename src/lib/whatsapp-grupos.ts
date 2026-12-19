// Limites e mensagens da criação de grupos pela API oficial do WhatsApp (Meta).

export const LIMITES_GRUPO = { nome: 128, descricao: 2048, participantes: 8 } as const;

export function telefoneConvite(valor: string): string {
  const telefone = valor.replace(/\D/g, "");
  if (!/^\d{8,15}$/.test(telefone)) throw new Error("Informe o número com código do país e DDD.");
  return telefone;
}

export function pessoasDoGrupo(valores: string[]): string[] {
  const pessoas = [...new Set(valores.map(telefoneConvite))];
  if (pessoas.length > LIMITES_GRUPO.participantes) throw new Error("Selecione no máximo 8 pessoas.");
  return pessoas;
}

export function conviteNaJanela(ultimaEntrada: string | null, agora = Date.now()): boolean {
  const entrada = ultimaEntrada ? Date.parse(ultimaEntrada) : NaN;
  return Number.isFinite(entrada) && entrada <= agora && agora - entrada < 24 * 60 * 60 * 1000;
}

export function linkConviteValido(link: unknown): link is string {
  return typeof link === "string" && /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+$/.test(link);
}

export const AVISO_ELEGIBILIDADE =
  "A Meta só libera grupos para números com Conta Comercial Oficial (selo verificado) que usam apenas a API oficial, sem o aplicativo WhatsApp Business no mesmo número.";

type ErroMeta = { code?: number; error_subcode?: number; message?: string; error_user_msg?: string } | null | undefined;

/** Traduz a recusa da Meta em um motivo claro para quem está criando o grupo. */
export function explicarErroGrupo(erro: ErroMeta, status = 0): string {
  const texto = `${erro?.error_user_msg ?? ""} ${erro?.message ?? ""}`.trim();
  const codigo = erro?.code ? ` (código ${erro.code})` : "";
  if (erro?.code === 190 || status === 401) return "A autorização da Meta expirou. Conecte o WhatsApp novamente em Números.";
  if (/official business|\boba\b|eligib|not (allowed|available|supported)|nonexisting field|unsupported (post|get) request|unknown path/i.test(texto)) {
    return `A Meta não liberou grupos para este número${codigo}. ${AVISO_ELEGIBILIDADE}`;
  }
  if (erro?.code === 10 || erro?.code === 200 || /permission/i.test(texto)) {
    return `A Meta recusou por falta de permissão${codigo}. Reconecte o WhatsApp em Números e autorize o envio de mensagens.`;
  }
  if (erro?.code === 4 || erro?.code === 80007 || /rate limit|too many/i.test(texto)) {
    return `Muitas solicitações em pouco tempo${codigo}. Aguarde alguns minutos e tente de novo.`;
  }
  if (texto) return `A Meta recusou a solicitação: ${texto}${codigo}. ${AVISO_ELEGIBILIDADE}`;
  return `A Meta não respondeu à solicitação de grupo. ${AVISO_ELEGIBILIDADE}`;
}
