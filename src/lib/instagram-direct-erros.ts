/** Códigos persistidos são fechados: nunca armazenam respostas, tokens ou texto do cliente. */
export const ERROS_DIRECT = {
  failed: "A IA não conseguiu concluir a resposta. Confira a configuração e tente novamente com uma nova mensagem.",
  failed_config: "O assistente ou a chave de IA não está disponível. Confira Configurações e Chaves de API.",
  failed_history: "A Meta ainda não disponibilizou a conversa para a IA. Envie uma nova mensagem para tentar novamente.",
  failed_ai: "O serviço de IA falhou ao gerar a resposta. Confira a chave e a disponibilidade do serviço de IA.",
  failed_length: "A resposta da IA ultrapassou o limite de 1.000 caracteres do Direct e não foi enviada.",
  failed_meta: "A Meta recusou a solicitação do Direct. Confira as permissões da conta e tente novamente.",
  failed_auth: "A autorização do Instagram expirou ou foi revogada. Reconecte em Configurações.",
  failed_permission: "A Meta recusou a permissão de mensagens. Reconecte o Instagram autorizando o acesso ao Direct.",
  failed_window: "A Meta recusou o envio porque a janela de atendimento de 24 horas está fechada. Aguarde uma nova mensagem do contato.",
  failed_rate: "A Meta limitou temporariamente as solicitações. Aguarde antes de tentar novamente.",
  failed_network: "Não foi possível acessar a Meta. A conexão demorou demais ou está indisponível.",
} as const;
export type FalhaDirect = keyof typeof ERROS_DIRECT;
export function avisoFalhaDirect(status: string): string | null {
  return Object.hasOwn(ERROS_DIRECT, status) ? ERROS_DIRECT[status as FalhaDirect] : null;
}
export function classificarErroMeta(code?: number, subcode?: number, httpStatus?: number): FalhaDirect {
  if (code === 190) return "failed_auth";
  if (subcode === 2018278) return "failed_window";
  if (code === 10 || code === 200) return "failed_permission";
  if (httpStatus === 429 || [4, 17, 32, 613].includes(code ?? 0)) return "failed_rate";
  return "failed_meta";
}
export const INTERVALO_DIRECT_MS = 5000;