// Ligação feita pela IA: o propósito que a pessoa define, os modelos prontos e o resultado que o atendente devolve.
import { z } from "zod";

import { TARIFAS } from "./voz-tarifas";
import { precoDaVoz, vozDaLista } from "./vozes-atendente";

const e164 = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use o número com código do país e DDD, como +5511999999999.");

export const VELOCIDADES = { devagar: "Devagar", normal: "Normal", rapida: "Rápida" } as const;
export const JEITOS = { acolhedor: "Acolhedor", formal: "Formal", animado: "Animado", direto: "Direto" } as const;
export type Velocidade = keyof typeof VELOCIDADES;
export type Jeito = keyof typeof JEITOS;

export const ligacaoIaSchema = z.object({
  telefone_destino: e164,
  id_configuracao_sip: z.string().min(1, "Escolha o número de origem."),
  nome: z.string().trim().max(80).default(""),
  objetivo: z.string().trim().min(1, "Escreva o objetivo da ligação.").max(4000),
  sucesso: z.string().trim().max(500).default(""),
  contexto: z.string().trim().max(4000).default(""),
  saudacao: z.string().trim().min(1, "Escreva a primeira fala.").max(500),
  voz_id: z.string().trim().refine((v) => !!vozDaLista(v), "Escolha uma voz da lista."),
  velocidade: z.enum(["devagar", "normal", "rapida"]).default("normal"),
  jeito: z.enum(["acolhedor", "formal", "animado", "direto"]).default("acolhedor"),
  transferencia: z.union([e164, z.literal("")]).default(""),
  quando_transferir: z.string().trim().max(500).default(""),
  /** Dita antes de desligar; vazia, a IA se despede do jeito dela. */
  despedida: z.string().trim().max(300).default(""),
  id_assistente: z.string().uuid("Assistente inválido").optional(),
});
export type LigacaoIa = z.output<typeof ligacaoIaSchema>;

/** Quanto a IA acrescenta ao minuto da ligação feita: o preço do grupo da voz menos a tarifa comum de recebida. */
export const adicionalVoz = (voz: string) => precoDaVoz(voz) - TARIFAS.receber[0];

/** Troca [nome]. Sem nome, tira do cumprimento ("Oi, [nome]!") e usa "a pessoa" no resto. */
export function preencherNome(texto: string, nome: string) {
  if (nome) return texto.replace(/\[nome\]/gi, () => nome);
  return texto.replace(/,?\s*\[nome\](?=\s*[!.?,])/gi, "").replace(/\[nome\]/gi, "a pessoa");
}

export const RESULTADOS_IA = {
  cumprido: "Objetivo cumprido",
  nao_cumprido: "Objetivo não cumprido",
  caixa_postal: "Caixa postal",
  nao_ligar: "Pediu para não ligar",
} as const;
export type ResultadoIa = keyof typeof RESULTADOS_IA;

/** O atendente deixa o resultado nos dados da sala ao terminar. */
export function lerResultadoIa(dados: unknown): { resultado: ResultadoIa; resumo: string } | null {
  try {
    const d = JSON.parse(String(dados ?? "")) as { resultado?: unknown; resumo?: unknown } | null;
    if (!d || typeof d.resultado !== "string" || !Object.hasOwn(RESULTADOS_IA, d.resultado)) return null;
    return { resultado: d.resultado as ResultadoIa, resumo: typeof d.resumo === "string" ? d.resumo.slice(0, 600) : "" };
  } catch {
    return null;
  }
}

type Modelo = { id: string; nome: string; objetivo: string; sucesso: string; contexto: string; saudacao: string };
/** Pontos de partida. O que está entre colchetes, fora [nome], é para a pessoa completar. */
export const MODELOS_LIGACAO: readonly Modelo[] = [
  { id: "horario", nome: "Confirmar horário", objetivo: "Confirmar com [nome] o horário de [dia e hora].", sucesso: "A pessoa confirmou ou escolheu outro horário.", contexto: "Endereço: \nOutros horários livres: ", saudacao: "Oi, [nome]! Sou a assistente virtual da [empresa]. Posso confirmar o seu horário de [dia e hora]?" },
  { id: "orcamento", nome: "Retomar orçamento", objetivo: "Saber se [nome] ainda tem interesse no orçamento de [serviço] e tirar dúvidas.", sucesso: "A pessoa quis seguir ou aceitou falar com um vendedor.", contexto: "O que foi orçado: \nValor e condições: ", saudacao: "Oi, [nome]! Sou a assistente virtual da [empresa]. Você pediu um orçamento de [serviço]. Posso ajudar com alguma dúvida?" },
  { id: "pesquisa", nome: "Pesquisa de satisfação", objetivo: "Pedir a [nome] uma nota de 0 a 10 para o atendimento e o motivo da nota.", sucesso: "A pessoa deu a nota e o motivo.", contexto: "Atendimento avaliado: ", saudacao: "Oi, [nome]! Sou a assistente virtual da [empresa]. Você tem um minuto para avaliar o nosso atendimento?" },
  { id: "cobranca", nome: "Lembrete de pagamento", objetivo: "Avisar [nome] sobre o pagamento em aberto e combinar uma data. Só fale do assunto depois de confirmar que é a pessoa certa.", sucesso: "A pessoa informou quando vai pagar ou disse que já pagou.", contexto: "Valor e vencimento: \nFormas de pagamento: ", saudacao: "Oi! Sou a assistente virtual da [empresa]. Eu falo com [nome]?" },
];

/** Partes do modelo que ainda faltam completar, como [empresa]. */
export const faltaCompletar = (...textos: string[]) => [...new Set(textos.flatMap((t) => t.match(/\[[^\[\]\n]{1,40}\]/g) ?? []).filter((c) => c.toLowerCase() !== "[nome]"))];
