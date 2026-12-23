import { chatDb } from "@/integrations/supabase/chat-db.server";
import { confirmarComLink, normalizarLinkReuniao } from "./reuniao-link";
import { horarioLivre, horariosLivres, identificadoresDoCliente, normalizarReuniao, reunioesDoCliente, rotuloHorario, type DadosReuniao, type Ocupado, type ReuniaoCliente, type ReuniaoConfig } from "./agenda-ia";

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

export type ResultadoReuniao = "agendado" | "agendado-local" | "ocupado" | "pendente" | "falhou";

/** Confere de novo a disponibilidade e cria o compromisso. */
export async function registrarReuniao(input: {
  userId: string;
  cfg: ReuniaoConfig;
  inicio: Date;
  contatoNome: string | null;
  contato: string;
  canal: "WhatsApp" | "Instagram" | "Facebook";
  agenteNome: string | null;
  /** Identificador do contato no canal (número do WhatsApp ou ID do Instagram). */
  contatoId: string;
  dados: DadosReuniao;
}): Promise<ResultadoReuniao> {
  const { userId, cfg, inicio } = input;
  if (inicio.getTime() <= Date.now()) return "ocupado";
  const fim = new Date(inicio.getTime() + cfg.duracao * 60_000);
  const janelaDe = new Date(inicio.getTime() - (cfg.intervalo + 1) * 60_000);
  const janelaAte = new Date(fim.getTime() + (cfg.intervalo + 1) * 60_000);
  if (!horarioLivre(inicio, cfg, await ocupados(userId, janelaDe, janelaAte))) return "ocupado";
  const nome = input.dados.nome || input.contatoNome?.trim() || input.contato;
  // Dados do cliente ficam guardados com a reunião: servem para consultas e para o lembrete.
  const guardar = async (confirmar = false) => {
    const r = await chatDb.from("reunioes_clientes").insert({ user_id: userId, canal: input.canal, contato: input.contatoId, nome: input.dados.nome,
      telefone: input.dados.telefone, email: input.dados.email, inicio: inicio.toISOString(), fim: fim.toISOString(), agente: input.agenteNome });
    if (r.error) console.warn("agenda ia: dados da reunião não guardados (rode docs/migrations/20261208_reunioes_clientes.sql)", r.error.message);
    const { avisarReuniaoMarcada } = await import("./emails-conta.server");
    await avisarReuniaoMarcada({ userId, inicio, nome, canal: input.canal, contato: input.contato, telefone: input.dados.telefone, email: input.dados.email, agente: input.agenteNome, confirmar });
  };
  const titulo = `Reunião com ${nome}`.slice(0, 160);
  const descricao = [`Agendado automaticamente pela IA${input.agenteNome ? ` (${input.agenteNome})` : ""} via ${input.canal}.`, `Contato: ${input.contato}`,
    `Nome: ${input.dados.nome}`, `Telefone: ${input.dados.telefone}`, `E-mail: ${input.dados.email}`].join("\n");
  const ev = { titulo, descricao, inicio: inicio.toISOString(), fim: fim.toISOString() };
  const { criarGoogle, tokenGoogle } = await import("./google-agenda.server");
  if (await tokenGoogle(userId).catch(() => null)) {
    try {
      await criarGoogle(userId, ev);
      await guardar();
      return "agendado";
    } catch (e) {
      console.error("agenda ia: Google recusou", e instanceof Error ? e.message : e);
      // Guarda na agenda interna, marcado para a equipe confirmar.
      const r = await chatDb.from("agenda_eventos").insert({ ...ev, descricao: `${descricao}\nAtenção: o Google Agenda recusou este evento; confirme o horário com o cliente.`, contato: input.contato, origem: "ia", visto: false, user_id: userId });
      if (!r.error) await guardar(true);
      return r.error ? "falhou" : "pendente";
    }
  }
  const link = normalizarLinkReuniao(cfg.linkPadrao);
  const r = await chatDb.from("agenda_eventos").insert({ ...ev, descricao: link ? `${descricao}\nLink da reunião: ${link}` : descricao, contato: input.contato, origem: "ia", visto: false, user_id: userId });
  if (r.error) {
    console.error("agenda ia: agenda interna", r.error.message);
    return "falhou";
  }
  await guardar();
  return "agendado-local";
}

export function respostaResultado(r: ResultadoReuniao, resposta: string, inicio: Date, livres: Date[], linkPadrao = "") {
  if (r === "agendado-local") return confirmarComLink(resposta, linkPadrao);
  if (r === "agendado") return resposta;
  if (r === "ocupado") {
    const outros = livres.filter((l) => l.getTime() !== inicio.getTime()).slice(0, 4).map(rotuloHorario).join("; ");
    return outros ? `Esse horário acabou de ser ocupado. Tenho disponível: ${outros}. Qual prefere?` : "Esse horário acabou de ser ocupado. Vou verificar outro horário com a equipe e te retorno.";
  }
  return `Recebi sua confirmação para ${rotuloHorario(inicio)}. Nossa equipe vai confirmar o horário com você em instantes.`;
}

type TabelaControle = "whatsapp_ai_conversation_controls" | "instagram_direct_controles" | "facebook_direct_controles";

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

/**
 * Próximas reuniões deste cliente: mesmo contato do canal, ou telefone/e-mail que ele informou na conversa.
 * Devolve lista vazia se a tabela ainda não existir.
 */
export async function reunioesMarcadasDoCliente(input: { userId: string; canal: "WhatsApp" | "Instagram" | "Facebook"; contatoId: string; telefone?: string | null; textosCliente: string[] }): Promise<Date[]> {
  const { data, error } = await chatDb.from("reunioes_clientes").select("canal, contato, telefone, email, inicio")
    .eq("user_id", input.userId).gt("inicio", new Date().toISOString()).order("inicio").limit(500);
  if (error) return [];
  const ids = identificadoresDoCliente(input.textosCliente);
  const minhas = reunioesDoCliente((data ?? []) as ReuniaoCliente[], { canal: input.canal, contato: input.contatoId,
    telefones: [...ids.telefones, ...(input.telefone ? [input.telefone] : [])], emails: ids.emails });
  return minhas.slice(0, 5).map((r) => new Date(r.inicio));
}
