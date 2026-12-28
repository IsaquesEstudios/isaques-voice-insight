// Ligação feita pela IA: o propósito que a pessoa define, os modelos prontos e o resultado que o atendente devolve.
import { z } from "zod";

import { classificarNumero, TARIFAS } from "./voz-tarifas";
import { precoDaVoz, VOZ_PADRAO, vozDaLista } from "./vozes-atendente";

const e164 = z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use o número com código do país e DDD, como +5511999999999.");

export const VELOCIDADES = { devagar: "Devagar", normal: "Normal", rapida: "Rápida" } as const;
export const JEITOS = { acolhedor: "Acolhedor", formal: "Formal", animado: "Animado", direto: "Direto" } as const;
export type Velocidade = keyof typeof VELOCIDADES;
export type Jeito = keyof typeof JEITOS;

/** Como o agente fala. Fica salvo no agente e vale para toda ligação feita com ele. */
export type VozDoAgente = { voz_id: string; velocidade: Velocidade; jeito: Jeito };
export const VOZ_DO_AGENTE: VozDoAgente = { voz_id: VOZ_PADRAO, velocidade: "normal", jeito: "acolhedor" };
export const vozDoAgenteSchema = z.object({
  voz_id: z.string().trim().refine((v) => !!vozDaLista(v), "Escolha uma voz da lista."),
  velocidade: z.enum(["devagar", "normal", "rapida"]),
  jeito: z.enum(["acolhedor", "formal", "animado", "direto"]),
});
/** Lê o que está salvo; cada parte que falta ou não existe mais vira a padrão. */
export function normalizarVoz(valor: unknown): VozDoAgente {
  const v = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const { voz_id, velocidade, jeito } = vozDoAgenteSchema.shape;
  return {
    voz_id: voz_id.safeParse(v["voz_id"]).data ?? VOZ_DO_AGENTE.voz_id,
    velocidade: velocidade.safeParse(v["velocidade"]).data ?? VOZ_DO_AGENTE.velocidade,
    jeito: jeito.safeParse(v["jeito"]).data ?? VOZ_DO_AGENTE.jeito,
  };
}

/** Letras do prompt do agente que vão para a ligação: a sala leva tudo, e o LiveKit aceita até 64 KB. */
export const LIMITE_CONHECIMENTO = 20_000;
export const LIMITE_REDIRECIONAMENTOS = 5;
/** Com alguém em conversa redirecionada: a lista espera, ou segue com o próximo número livre. */
export const ENQUANTO_ATENDE = { pausar: "Pausar a lista", proximo: "Usar o próximo número livre" } as const;
/** O telefone do atendente na sala: é por este começo que a cobrança e a campanha o reconhecem. */
export const PREFIXO_ATENDENTE = "atendente-";
/** Quem recebe a ligação, na ordem. Campanhas antigas têm um número só, em `transferencia`. */
export const numerosDeRedirecionamento = (d: { transferencias?: string[]; transferencia?: string }) =>
  [...new Set(d.transferencias?.length ? d.transferencias : d.transferencia ? [d.transferencia] : [])];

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
  /** Campo antigo, de um número só. */
  transferencia: z.union([e164, z.literal("")]).default(""),
  transferencias: z.array(e164.refine((n) => !!classificarNumero(n), "Só é possível redirecionar para telefones fixos e celulares do Brasil.")).max(LIMITE_REDIRECIONAMENTOS, `Use até ${LIMITE_REDIRECIONAMENTOS} números de redirecionamento.`).default([]),
  enquanto_atende: z.enum(["pausar", "proximo"]).default("proximo"),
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
