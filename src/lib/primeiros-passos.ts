import { podeAcessar } from "@/lib/equipe";

type Acesso = Parameters<typeof podeAcessar>[1];

/** Passos do guia "Comece por aqui", na ordem em que a conta deve ser preparada. */
export const PRIMEIROS_PASSOS = [
  {
    id: "canais",
    titulo: "Conecte seus canais de atendimento",
    descricao:
      "Vincule o número do WhatsApp e a conta do Instagram para que as conversas dos seus clientes cheguem ao painel.",
    acoes: [
      { rotulo: "Conectar WhatsApp", to: "/whatsapp-numeros" },
      { rotulo: "Conectar Instagram", to: "/instagram-configuracoes" },
    ],
  },
  {
    id: "assistente",
    titulo: "Crie seu assistente virtual",
    descricao:
      "Defina o nome, as instruções do seu negócio e quais dados o assistente deve pedir ao cliente durante o atendimento.",
    acoes: [{ rotulo: "Abrir Assistentes Virtuais", to: "/assistentes" }],
  },
  {
    id: "agenda",
    titulo: "Prepare a agenda de reuniões",
    descricao:
      "Conecte sua conta do Google em Integrações para o assistente marcar reuniões na sua agenda. Sem o Google, informe o link padrão da reunião nas opções do assistente.",
    acoes: [
      { rotulo: "Abrir Agenda", to: "/agenda" },
      { rotulo: "Abrir Integrações", to: "/chaves-api" },
    ],
  },
  {
    id: "equipe",
    titulo: "Adicione sua equipe",
    descricao:
      "Convide colaboradores para a sua conta e escolha quais páginas cada um pode ver.",
    acoes: [{ rotulo: "Gerenciar equipe", to: "/equipe" }],
  },
  {
    id: "faturamento",
    titulo: "Confira seu plano e faturamento",
    descricao:
      "Veja a situação da sua assinatura e mantenha o pagamento em dia para o atendimento não parar.",
    acoes: [{ rotulo: "Ver faturamento", to: "/cobranca" }],
  },
  {
    id: "teste",
    titulo: "Faça o primeiro teste",
    descricao:
      "Envie uma mensagem de outro celular para o número conectado e acompanhe a resposta do assistente na tela de conversas.",
    acoes: [{ rotulo: "Abrir conversas", to: "/whatsapp" }],
  },
] as const;

export type PrimeiroPasso = (typeof PRIMEIROS_PASSOS)[number];
export type AcaoPasso = PrimeiroPasso["acoes"][number];

/** Mostra só os passos e atalhos que a pessoa pode abrir; passo sem atalho liberado some. */
export function passosVisiveis(acesso: Acesso) {
  return PRIMEIROS_PASSOS.map((passo) => ({
    id: passo.id,
    titulo: passo.titulo,
    descricao: passo.descricao,
    acoes: passo.acoes.filter((a: AcaoPasso) => podeAcessar(a.to, acesso)),
  })).filter((passo) => passo.acoes.length > 0);
}
