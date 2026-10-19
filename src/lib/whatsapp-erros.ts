/** Tradução dos códigos de falha de entrega da Meta (WhatsApp Cloud API). */
const ERROS: Record<string, string> = {
  "0": "Falha de autenticação com a Meta. Reconecte o número.",
  "3": "O app não tem permissão para esta ação na Meta.",
  "10": "Sem permissão para enviar por este número. Reconecte o número.",
  "190": "A autorização da Meta expirou. Reconecte o número.",
  "200": "Permissão negada pela Meta.",
  "368": "Envio bloqueado temporariamente por violação de política.",
  "130429": "Limite de envios atingido. Tente mais tarde.",
  "130472": "O contato faz parte de um experimento da Meta e não recebeu.",
  "130497": "A conta não pode enviar para contatos deste país.",
  "131000": "Erro desconhecido na Meta. Tente novamente.",
  "131005": "Acesso negado pela Meta.",
  "131008": "Faltou um dado obrigatório no envio.",
  "131009": "Dado inválido no envio.",
  "131016": "O serviço da Meta está indisponível. Tente mais tarde.",
  "131021": "Não é possível enviar para o próprio número.",
  "131026": "O contato não pode receber (sem WhatsApp, versão antiga ou não aceitou os termos).",
  "131031": "Conta comercial bloqueada pela Meta.",
  "131042": "Problema de pagamento na conta da Meta. Cadastre uma forma de pagamento.",
  "131045": "Número não registrado na Meta.",
  "131047": "Janela de 24h expirada. Use um template aprovado.",
  "131048": "Envio limitado por denúncias de spam. Aguarde.",
  "131049": "A Meta não entregou para preservar o engajamento do contato.",
  "131050": "O contato bloqueou mensagens de marketing.",
  "131051": "Tipo de mensagem não suportado.",
  "131052": "Não foi possível baixar a mídia enviada pelo contato.",
  "131053": "Não foi possível enviar a mídia (formato ou tamanho inválido).",
  "131056": "Muitas mensagens para o mesmo contato em pouco tempo.",
  "131057": "Conta em manutenção na Meta.",
  "132000": "Quantidade de variáveis do template não confere.",
  "132001": "Template não existe ou não está aprovado neste idioma.",
  "132005": "Texto do template muito longo.",
  "132007": "O template viola as políticas da Meta.",
  "132012": "Formato das variáveis do template inválido.",
  "132015": "Template pausado por baixa qualidade.",
  "132016": "Template desativado por baixa qualidade.",
  "133010": "Número não registrado na Meta.",
};

/** Recebe o status salvo ("failed" ou "failed:CODIGO") e devolve o motivo em português. */
export function motivoFalhaWhatsapp(status: string | null | undefined): string {
  if (status === "falhou") return "não enviada";
  const codigo = status?.startsWith("failed:") ? status.slice(7) : "";
  if (!codigo) return "não entregue pela Meta";
  return `não entregue: ${ERROS[codigo] ?? "recusada pela Meta"} (código ${codigo})`;
}
