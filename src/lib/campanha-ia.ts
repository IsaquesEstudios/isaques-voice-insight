// Campanha de ligações da IA: um propósito para a lista toda, com as colunas da planilha mudando por contato.
import { z } from "zod";

import { camposDesconhecidos, normalizarCampo, partesPrompt, preencherPrompt, type LeadCsv } from "./campanha-csv";
import { ligacaoIaSchema, preencherNome, type LigacaoIa } from "./ligacao-ia";
import { classificarNumero, LIMITE_SIMULTANEAS } from "./voz-tarifas";

export const LIMITE_CONTATOS = 2000;
export const HORA_MINIMA = 8;
export const HORA_MAXIMA = 21;
export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export const propositoSchema = ligacaoIaSchema.omit({ telefone_destino: true, id_configuracao_sip: true, nome: true });
export type Proposito = z.output<typeof propositoSchema>;

const base = z.object({
  nome: z.string().trim().min(1, "Dê um nome à campanha.").max(100),
  id_configuracao_sip: z.string().min(1, "Escolha o número de origem."),
  proposito: propositoSchema,
  simultaneas: z.number().int().min(1).max(LIMITE_SIMULTANEAS),
  dias: z.array(z.number().int().min(0).max(6)).min(1, "Escolha ao menos um dia.").max(7),
  hora_inicio: z.number().int().min(HORA_MINIMA).max(HORA_MAXIMA - 1),
  hora_fim: z.number().int().min(HORA_MINIMA + 1).max(HORA_MAXIMA),
  tentativas: z.number().int().min(1).max(3),
  contatos: z.array(z.object({ nome: z.string().max(500), telefone: z.string().max(20), campos: z.record(z.string().max(60), z.string().max(500)) })).min(1, "Importe a lista de contatos.").max(LIMITE_CONTATOS, `A lista aceita até ${LIMITE_CONTATOS} contatos.`),
});
const horarioCerto = [(c: { hora_inicio: number; hora_fim: number }) => c.hora_fim > c.hora_inicio, "O horário final precisa ser depois do inicial."] as const;
export const campanhaIaSchema = base.refine(...horarioCerto);
export type CampanhaIa = z.output<typeof campanhaIaSchema>;
/** Tudo menos a lista, que fica como foi importada. */
export const editarCampanhaIaSchema = base.omit({ contatos: true }).extend({ id: z.string().uuid() }).refine(...horarioCerto);
export type EdicaoCampanhaIa = z.output<typeof editarCampanhaIaSchema>;
/** Uma campanha pronta para editar, só com os contatos que ainda faltam. */
export type CampanhaParaEditar = EdicaoCampanhaIa & { contatos: LeadCsv[] };

type Janela = { dias: number[]; hora_inicio: number; hora_fim: number };
const RELOGIO = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", hourCycle: "h23" });
const SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DIAS_INTEIROS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function emBrasilia(agora: Date) {
  const p = Object.fromEntries(RELOGIO.formatToParts(agora).map((x) => [x.type, x.value]));
  return { dia: SEMANA.indexOf(p["weekday"] ?? ""), hora: Number(p["hour"]) };
}
/** Dia e hora de Brasília dentro do que a pessoa escolheu. */
export function dentroDaJanela(j: Janela, agora: Date) {
  const { dia, hora } = emBrasilia(agora);
  return j.dias.includes(dia) && hora >= j.hora_inicio && hora < j.hora_fim;
}
/** Quando a campanha começa a ligar. Vazio = já está no horário (ou nenhum dia escolhido). */
export function proximoInicio(j: Janela, agora: Date) {
  if (dentroDaJanela(j, agora)) return "";
  const { dia, hora } = emBrasilia(agora);
  for (let i = hora < j.hora_inicio ? 0 : 1; i <= 7; i++) {
    const d = (dia + i) % 7;
    if (j.dias.includes(d)) return `${i === 0 ? "hoje" : i === 1 ? `amanhã, ${DIAS_INTEIROS[d]}` : i === 7 ? `${DIAS_INTEIROS[d]} que vem` : DIAS_INTEIROS[d]}, às ${j.hora_inicio}h`;
  }
  return "";
}

type Textos = Pick<LigacaoIa, "objetivo" | "sucesso" | "contexto" | "saudacao">;
const textosDe = (p: Textos) => [p.objetivo, p.sucesso, p.contexto, p.saudacao];

/** O que a IA vai falar com este contato. */
export function textosDoContato(p: Textos, c: LeadCsv) {
  // Sem coluna de nome, a lista usa o telefone no lugar; ele não pode ser falado.
  const nome = c.nome === c.telefone ? "" : c.nome.trim().slice(0, 80);
  const { nome: _nome, ...campos } = c.campos;
  void _nome;
  const trocar = (t: string) => preencherNome(preencherPrompt(t, campos), nome);
  return { nome, objetivo: trocar(p.objetivo), sucesso: trocar(p.sucesso), contexto: trocar(p.contexto), saudacao: trocar(p.saudacao) };
}

/** Marcadores do texto que não são colunas da lista. */
export const marcadoresSemColuna = (p: Textos, campos: string[]) => camposDesconhecidos(textosDe(p).join("\n"), [...campos, "nome"]);

/** Separa quem pode ser chamado: telefone do Brasil e todas as colunas usadas no texto preenchidas. */
export function prepararContatos(p: Textos, contatos: LeadCsv[]) {
  const usados = [...new Set(partesPrompt(textosDe(p).join("\n"), []).flatMap((x) => (x.campo && x.campo !== normalizarCampo("nome") ? [x.campo] : [])))];
  const prontos: LeadCsv[] = [];
  let fora = 0, semCampo = 0;
  for (const c of contatos) {
    if (!classificarNumero(c.telefone)) fora += 1;
    else if (usados.some((u) => !c.campos[u]?.trim())) semCampo += 1;
    else prontos.push(c);
  }
  return { prontos, fora, semCampo };
}

export type SituacaoCampanha = "ativa" | "pausada" | "concluida";
export type CampanhaResumo = { id: string; nome: string; status: SituacaoCampanha; motivo: string | null; criada_em: string; dias: number[]; hora_inicio: number; hora_fim: number; total: number; na_fila: number; cumpridos: number; custo: number };
export type SituacaoContato = "pendente" | "chamando" | "concluido" | "nao_atendeu" | "nao_ligar" | "falhou";
export type ContatoResumo = { id: string; nome: string; telefone: string; status: SituacaoContato; tentativas: number; proxima_em: string; resultado: string | null; resumo: string | null };
