// Campanha de ligações da IA: um propósito para a lista toda, com as colunas da planilha mudando por contato.
import { z } from "zod";

import { camposDesconhecidos, normalizarCampo, normalizarTelefone, partesPrompt, preencherPrompt, type LeadCsv } from "./campanha-csv";
import { ligacaoIaSchema, normalizarVoz, numerosDeRedirecionamento, preencherNome, type LigacaoIa } from "./ligacao-ia";
import { classificarNumero, LIMITE_SIMULTANEAS } from "./voz-tarifas";

export const LIMITE_CONTATOS = 2000;
export const HORA_MINIMA = 8;
export const HORA_MAXIMA = 21;

export const propositoSchema = ligacaoIaSchema.omit({ telefone_destino: true, id_configuracao_sip: true, nome: true });
export type Proposito = z.output<typeof propositoSchema>;

const base = z.object({
  nome: z.string().trim().min(1, "Dê um nome à campanha.").max(100),
  id_configuracao_sip: z.string().min(1, "Escolha o número de origem."),
  proposito: propositoSchema,
  simultaneas: z.number().int().min(1).max(LIMITE_SIMULTANEAS),
  /** "agora" ou a data e hora marcadas. */
  inicio: z.union([z.literal("agora"), z.string().datetime()]),
  tentativas: z.number().int().min(1).max(3),
  contatos: z.array(z.object({ nome: z.string().max(500), telefone: z.string().max(20), campos: z.record(z.string().max(60), z.string().max(500)) })).min(1, "Importe a lista de contatos.").max(LIMITE_CONTATOS, `A lista aceita até ${LIMITE_CONTATOS} contatos.`),
});
export const campanhaIaSchema = base;
export type CampanhaIa = z.output<typeof campanhaIaSchema>;
/** Tudo menos a lista, que fica como foi importada. Sem `inicio`, ele não muda. */
export const editarCampanhaIaSchema = base.omit({ contatos: true, inicio: true }).extend({ id: z.string().uuid(), inicio: base.shape.inicio.optional() });
export type EdicaoCampanhaIa = z.output<typeof editarCampanhaIaSchema>;
/** Uma campanha pronta para editar, só com os contatos que ainda faltam. `inicio` só vem quando ainda está por chegar. */
export type CampanhaParaEditar = Omit<EdicaoCampanhaIa, "inicio"> & { inicio: string | null; comecou: boolean; status: SituacaoCampanha; contatos: LeadCsv[] };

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

// O Brasil não tem horário de verão: Brasília é sempre -03:00.
export function deBrasilia(data: string, hora: string) {
  const d = new Date(`${data}T${hora}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function paraBrasilia(d: Date) {
  const [data = "", hora = ""] = new Date(d.getTime() - 3 * 3_600_000).toISOString().split("T");
  return { data, hora: hora.slice(0, 5) };
}
/** Das 21h às 8h ninguém é chamado, a não ser que a pessoa tenha começado a campanha nesse horário. */
export function ehNoite(d: Date) {
  const { hora } = emBrasilia(d);
  return hora < HORA_MINIMA || hora >= HORA_MAXIMA;
}
/** As próximas 8h de Brasília. */
export function proximaManha(agora: Date) {
  const manha = deBrasilia(paraBrasilia(agora).data, `0${HORA_MINIMA}:00`)!;
  return manha > agora ? manha : new Date(manha.getTime() + 86_400_000);
}
export const dataEHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const CAMPOS_TEXTO = ["objetivo", "sucesso", "contexto", "saudacao", "quando_transferir", "despedida"] as const;
// Campanhas salvas antes de um campo existir não o têm.
type Textos = Partial<Pick<LigacaoIa, (typeof CAMPOS_TEXTO)[number]>>;
const textosDe = (p: Textos) => CAMPOS_TEXTO.map((c) => p[c] ?? "");

/** O que a IA vai falar com este contato. */
export function textosDoContato(p: Textos, c: LeadCsv) {
  // Sem coluna de nome, a lista usa o telefone no lugar; ele não pode ser falado.
  const nome = c.nome === c.telefone ? "" : c.nome.trim().slice(0, 80);
  const { nome: _nome, ...campos } = c.campos;
  void _nome;
  const trocar = (t: string) => preencherNome(preencherPrompt(t, campos), nome);
  return { nome, ...(Object.fromEntries(CAMPOS_TEXTO.map((t) => [t, trocar(p[t] ?? "")])) as Record<(typeof CAMPOS_TEXTO)[number], string>) };
}

/** Marcadores do texto que não são colunas da lista. */
export const marcadoresSemColuna = (p: Textos, campos: string[]) => camposDesconhecidos(textosDe(p).join("\n"), [...campos, "nome"]);

/** O que ainda falta escrever na campanha, em uma frase. Vazio = pronto. */
export function pendenciaCampanha(p: Pick<LigacaoIa, "objetivo" | "saudacao" | "despedida" | "quando_transferir" | "transferencias">, colunas: string[]) {
  if (!p.objetivo.trim()) return "Escreva a missão da campanha.";
  if (!p.saudacao.trim()) return "Escreva a mensagem de início.";
  const numeros = p.transferencias.filter((n) => n.trim());
  const errado = numeros.find((n) => !classificarNumero(normalizarTelefone(n)));
  if (errado) return `Confira o número de redirecionamento ${errado}: use DDD e número.`;
  if (p.quando_transferir.trim() && !numeros.length) return "Informe o número com DDD para redirecionar.";
  const falta = marcadoresSemColuna(p, colunas);
  return falta.length ? `Não há coluna ${falta.map((c) => `[${c}]`).join(", ")} na lista. Troque pelo texto certo.` : "";
}

/** Campanhas salvas com "deu certo se" e "o que ela precisa saber" abrem com tudo na missão. */
export function propositoAntigo(p: Partial<Proposito>) {
  return {
    ...p, ...normalizarVoz(p), sucesso: "", contexto: "", despedida: p.despedida ?? "", transferencia: "",
    transferencias: numerosDeRedirecionamento(p), enquanto_atende: p.enquanto_atende ?? ("proximo" as const),
    objetivo: [p.objetivo, p.sucesso && `Deu certo se: ${p.sucesso}`, p.contexto].filter(Boolean).join("\n"),
    quando_transferir: p.quando_transferir ?? "",
  };
}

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
export type CampanhaResumo = { id: string; nome: string; status: SituacaoCampanha; motivo: string | null; criada_em: string; /** Só quando está agendada e a hora ainda não chegou. */ inicio: string | null; dias: number[]; hora_inicio: number; hora_fim: number; total: number; na_fila: number; cumpridos: number; custo: number; /** Conversas com um atendente agora. Ausente até o SQL novo rodar. */ atendendo?: number };
export type SituacaoContato = "pendente" | "chamando" | "concluido" | "nao_atendeu" | "nao_ligar" | "falhou";
export type ContatoResumo = { id: string; nome: string; telefone: string; status: SituacaoContato; tentativas: number; proxima_em: string; resultado: string | null; resumo: string | null };
