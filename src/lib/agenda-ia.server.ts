import { chatDb } from "@/integrations/supabase/chat-db.server";
import { horarioLivre, horariosLivres, normalizarReuniao, rotuloHorario, type Ocupado, type ReuniaoConfig } from "./agenda-ia";

/** Configuração de reuniões automáticas do assistente (desligada se a coluna ainda não existir). */
export async function carregarReuniao(userId: string, agentId: string): Promise<ReuniaoConfig> {
  const { data, error } = await chatDb.from("whatsapp_ai_agents").select("reunioes").eq("id", agentId).eq("user_id", userId).maybeSingle<{ reunioes: unknown }>();
  if (error) return normalizarReuniao(null);
  return normalizarReuniao(data?.reunioes);
}

/** Compromissos ocupados no Google Agenda (se conectado) e na agenda interna. */
async function ocupados(userId: string, de: Date, ate: Date): Promise<Ocupado[]> {
  const { listarGoogle } = await import("./google-agenda.server");
  const [google, locais] = await Promise.all([
    listarGoogle(userId, de.toISOString(), ate.toISOString()).catch(() => []),
    chatDb.from("agenda_eventos").select("inicio, fim").eq("user_id", userId).lt("inicio", ate.toISOString()).gt("fim", de.toISOString()).limit(1000),
  ]);
  return [...google.map((g) => ({ inicio: g.inicio, fim: g.fim })), ...((locais.error ? [] : locais.data) as Ocupado[])];
}

export async function horariosLivresAgenda(userId: string, cfg: ReuniaoConfig, agora = new Date()) {
  const ate = new Date(agora.getTime() + 15 * 86_400_000);
  return horariosLivres(cfg, await ocupados(userId, agora, ate), agora);
}

export type ResultadoReuniao = "agendado" | "ocupado" | "pendente" | "falhou";

/** Confere de novo a disponibilidade e cria o compromisso. */
export async function registrarReuniao(input: {
  userId: string;
  cfg: ReuniaoConfig;
  inicio: Date;
  contatoNome: string | null;
  contato: string;
  canal: "WhatsApp" | "Instagram";
  agenteNome: string | null;
}): Promise<ResultadoReuniao> {
  const { userId, cfg, inicio } = input;
  if (inicio.getTime() <= Date.now()) return "ocupado";
  const fim = new Date(inicio.getTime() + cfg.duracao * 60_000);
  const janelaDe = new Date(inicio.getTime() - (cfg.intervalo + 1) * 60_000);
  const janelaAte = new Date(fim.getTime() + (cfg.intervalo + 1) * 60_000);
  if (!horarioLivre(inicio, cfg, await ocupados(userId, janelaDe, janelaAte))) return "ocupado";
  const nome = input.contatoNome?.trim() || input.contato;
  const titulo = `Reunião com ${nome}`.slice(0, 160);
  const descricao = [`Agendado automaticamente pela IA${input.agenteNome ? ` (${input.agenteNome})` : ""} via ${input.canal}.`, `Contato: ${input.contato}`].join("\n");
  const ev = { titulo, descricao, inicio: inicio.toISOString(), fim: fim.toISOString() };
  const { criarGoogle, tokenGoogle } = await import("./google-agenda.server");
  if (await tokenGoogle(userId).catch(() => null)) {
    try {
      await criarGoogle(userId, ev);
      return "agendado";
    } catch (e) {
      console.error("agenda ia: Google recusou", e instanceof Error ? e.message : e);
      // Guarda na agenda interna, marcado para a equipe confirmar.
      const r = await chatDb.from("agenda_eventos").insert({ ...ev, descricao: `${descricao}\nAtenção: o Google Agenda recusou este evento; confirme o horário com o cliente.`, contato: input.contato, origem: "ia", visto: false, user_id: userId });
      return r.error ? "falhou" : "pendente";
    }
  }
  const r = await chatDb.from("agenda_eventos").insert({ ...ev, contato: input.contato, origem: "ia", visto: false, user_id: userId });
  if (r.error) {
    console.error("agenda ia: agenda interna", r.error.message);
    return "falhou";
  }
  return "agendado";
}

export function respostaResultado(r: ResultadoReuniao, resposta: string, inicio: Date, livres: Date[]) {
  if (r === "agendado") return resposta;
  if (r === "ocupado") {
    const outros = livres.filter((l) => l.getTime() !== inicio.getTime()).slice(0, 4).map(rotuloHorario).join("; ");
    return outros ? `Esse horário acabou de ser ocupado. Tenho disponível: ${outros}. Qual prefere?` : "Esse horário acabou de ser ocupado. Vou verificar outro horário com a equipe e te retorno.";
  }
  return `Recebi sua confirmação para ${rotuloHorario(inicio)}. Nossa equipe vai confirmar o horário com você em instantes.`;
}

type TabelaControle = "whatsapp_ai_conversation_controls" | "instagram_direct_controles";

export async function lerProposta(tabela: TabelaControle, filtro: Record<string, string>) {
  let q = chatDb.from(tabela).select("reuniao_proposta, reuniao_proposta_em");
  for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
  const { data, error } = await q.maybeSingle<{ reuniao_proposta: string | null; reuniao_proposta_em: string | null }>();
  if (error || !data?.reuniao_proposta || !data.reuniao_proposta_em) return null;
  return { inicio: new Date(data.reuniao_proposta), em: new Date(data.reuniao_proposta_em) };
}

export async function salvarProposta(tabela: TabelaControle, chave: Record<string, string>, onConflict: string | null, inicio: Date | null) {
  const r = await chatDb.from(tabela).upsert(
    { ...chave, reuniao_proposta: inicio ? inicio.toISOString() : null, reuniao_proposta_em: inicio ? new Date().toISOString() : null },
    onConflict ? { onConflict } : undefined,
  );
  if (r.error) console.warn("agenda ia: proposta não salva (rode docs/migrations/20261206_reunioes_ia.sql)", r.error.message);
}
