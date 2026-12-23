import { ehFinalizacao } from "./entrada-whatsapp";

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Só o atendimento atual, do mais antigo ao mais novo: recomeça depois da mensagem de finalização
 * ou de 24h sem mensagens, e nunca passa de 24h antes da mensagem mais recente.
 */
export function conversaAtual<T extends { direcao: string; texto?: string | null; criado_em?: string | null }>(
  mensagens: T[],
  finalizacao?: string | null,
): T[] {
  const quando = (m?: T) => Date.parse(m?.criado_em ?? "");
  let inicio = 0;
  mensagens.forEach((m, i) => {
    const anterior = mensagens[i - 1];
    if (!anterior) return;
    if (quando(m) - quando(anterior) > DIA_MS) inicio = i;
    if (anterior.direcao !== "entrada" && (/atendimento encerrado/i.test(anterior.texto ?? "") || ehFinalizacao(anterior.texto, finalizacao))) inicio = i;
  });
  const ultima = quando(mensagens[mensagens.length - 1]);
  while (inicio < mensagens.length - 1 && ultima - quando(mensagens[inicio]) > DIA_MS) inicio += 1;
  return mensagens.slice(inicio);
}

/** Data e hora de Brasília, para a IA entender "hoje", "amanhã" e "agora". */
export function agoraTexto(agora = new Date()): string {
  const texto = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(agora);
  return `[Data e hora atuais: ${texto} (horário de Brasília). Use para entender "hoje", "amanhã" ou "agora"; não cite sem necessidade.]`;
}
