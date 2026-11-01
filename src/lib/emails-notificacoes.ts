// Notificações que a seção E-mails oferece hoje + regras de destino.
// Módulo seguro para o navegador (sem chamadas de servidor).

export type NotificacaoEmailId = "reuniao" | "metricas";

export type NotificacaoEmail = {
  id: NotificacaoEmailId;
  titulo: string;
  descricao: string;
  padrao: boolean;
};

// Só estas duas notificações existem por enquanto.
export const NOTIFICACOES_EMAIL: readonly NotificacaoEmail[] = [
  {
    id: "reuniao",
    titulo: "Notificação de reunião com cliente",
    descricao: "Avisa por e-mail cada reunião com cliente marcada na sua Agenda.",
    padrao: true,
  },
  {
    id: "metricas",
    titulo: "Métricas entregues por e-mail",
    descricao:
      "Envia o resumo de métricas para o dono da conta, no e-mail usado para registrar a Omniasyn.",
    padrao: true,
  },
];

export const CHAVE_NOTIFICACOES = "omniasyn_email_notificacoes";

/**
 * E-mail que recebe as notificações: sempre o da conta (dono).
 * O login do colaborador nunca é usado como destino.
 */
export function resolverEmailDestino({
  emailPerfil,
  emailLogin,
  ehDono,
}: {
  emailPerfil?: string | null;
  emailLogin?: string | null;
  ehDono: boolean;
}): string {
  const perfil = (emailPerfil ?? "").trim();
  if (perfil) return perfil;
  if (ehDono) return (emailLogin ?? "").trim();
  return "";
}
