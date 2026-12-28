// O que o agente de IA leva para as ligações: o prompt e a voz.
import { idiomaDoAgente, promptUnificado } from "./assistente-config";
import { normalizarVoz, VOZ_DO_AGENTE, type QuemFala, type VozDoAgente } from "./ligacao-ia";

// A coluna `voz` não consta nos tipos gerados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const banco = async () => (await import("@/integrations/supabase/chat-db.server")).chatDb as any;
const TABELA = "whatsapp_ai_agents";
const semColuna = (erro: { message?: string } | null) => !!erro && /\bvoz\b/i.test(erro.message ?? "");

export type AgenteDaLigacao = { prompt: string; voz: VozDoAgente; agente: QuemFala };

/** O agente como está agora, lido do dono da conta. Null = não existe mais. */
export async function lerAgente(userId: string, id: string): Promise<AgenteDaLigacao | null> {
  const ler = async (colunas: string) => (await banco()).from(TABELA).select(colunas).eq("id", id).eq("user_id", userId).maybeSingle();
  let { data, error } = await ler("name, language, knowledge, quando_redirecionar, assuntos");
  if (error) ({ data, error } = await ler("name, language, knowledge"));
  if (error) throw new Error("Não foi possível ler o agente de IA. Tente novamente.");
  if (!data) return null;
  const { data: v, error: falha } = await ler("voz");
  if (falha && !semColuna(falha)) throw new Error("Não foi possível ler a voz do agente. Tente novamente.");
  return { prompt: promptUnificado(data), voz: normalizarVoz(v?.voz), agente: { nome: String(data.name ?? "").trim(), idioma: idiomaDoAgente(data.language) } };
}

/** O agente escolhido na tela. Null = nenhum escolhido. */
export async function agenteDaLigacao(userId: string, id: string | undefined): Promise<AgenteDaLigacao | null> {
  if (!id) return null;
  const agente = await lerAgente(userId, id);
  if (!agente) throw new Error("Agente de IA não encontrado.");
  return agente;
}

/** Vozes dos agentes da conta. Sem a coluna no banco, ninguém tem voz escolhida. */
export async function vozesDosAgentes(userId: string): Promise<Map<string, VozDoAgente>> {
  const { data, error } = await (await banco()).from(TABELA).select("id, voz").eq("user_id", userId);
  return new Map(((error ? [] : data) as { id: string; voz: unknown }[]).map((a) => [a.id, normalizarVoz(a.voz)]));
}

export async function salvarVozDoAgente(userId: string, id: string, voz: VozDoAgente) {
  const { error } = await (await banco()).from(TABELA).update({ voz }).eq("id", id).eq("user_id", userId);
  if (!error) return;
  if (!semColuna(error)) throw new Error("O agente foi salvo, mas a voz não. Salve de novo.");
  const padrao = (Object.keys(VOZ_DO_AGENTE) as (keyof VozDoAgente)[]).every((c) => voz[c] === VOZ_DO_AGENTE[c]);
  if (!padrao) throw new Error("O agente foi salvo, mas a voz não. Para escolher a voz, rode no banco externo o SQL docs/migrations/20261228_voz_do_agente.sql.");
}
