import { podeAcessar } from "@/lib/equipe";

type Acesso = Parameters<typeof podeAcessar>[1];

/** Os três passos do guia "Comece por aqui": com eles prontos, a IA já atende. */
export const PRIMEIROS_PASSOS = [
  {
    id: "ia",
    titulo: "Cadastre a chave da IA",
    descricao: "Informe a chave do Google Gemini. A chave reserva do ChatGPT é opcional.",
    rotas: ["/chaves-api"],
  },
  {
    id: "assistente",
    titulo: "Crie seu assistente virtual",
    descricao: "Dê um nome e as instruções do seu negócio para o assistente que vai atender.",
    rotas: ["/assistentes"],
  },
  {
    id: "canais",
    titulo: "Conecte suas redes e escolha o atendente",
    descricao: "Conecte WhatsApp, Instagram ou Facebook e escolha o assistente de cada um.",
    rotas: ["/whatsapp-numeros", "/instagram-configuracoes", "/facebook-configuracoes"],
  },
] as const;

/** Atalhos que ficam abaixo dos passos, sem contar como passo. */
export const ATALHOS_EXTRAS = [
  { rotulo: "Adicionar equipe", to: "/equipe" },
  { rotulo: "Ver faturamento", to: "/cobranca" },
] as const;

export type IdPasso = (typeof PRIMEIROS_PASSOS)[number]["id"];

/** Mostra só os passos que a pessoa pode configurar; em cada um, só as páginas liberadas. */
export function passosVisiveis(acesso: Acesso) {
  return PRIMEIROS_PASSOS.map((passo) => ({
    id: passo.id,
    titulo: passo.titulo,
    descricao: passo.descricao,
    rotas: passo.rotas.filter((rota: string) => podeAcessar(rota, acesso)),
  })).filter((passo) => passo.rotas.length > 0);
}

export function atalhosVisiveis(acesso: Acesso) {
  return ATALHOS_EXTRAS.filter((a) => podeAcessar(a.to, acesso));
}

export type SituacaoCanal = { conectado: boolean; comAtendente: boolean };

/** Nenhuma rede é obrigatória, mas toda rede conectada precisa de um atendente escolhido. */
export function canalSemAtendente(canais: SituacaoCanal[]) {
  return canais.some((c) => c.conectado && !c.comAtendente);
}

/** O passo das redes fica pronto com ao menos uma conectada e nenhuma sem atendente. */
export function canaisProntos(canais: SituacaoCanal[]) {
  return canais.some((c) => c.conectado) && !canalSemAtendente(canais);
}
