// Campanhas da IA: guarda a lista e, a cada minuto, chama os próximos contatos dentro do horário.
import type { LeadCsv } from "./campanha-csv";
import { dentroDaJanela, prepararContatos, textosDoContato, type CampanhaIa, type CampanhaParaEditar, type CampanhaResumo, type ContatoResumo, type EdicaoCampanhaIa, type Proposito } from "./campanha-ia";
import { adicionalVoz } from "./ligacao-ia";
import { LIMITE_CONHECIMENTO, ligarComIa } from "./ligacao-ia.server";
import { autorizarCampanha, bancoVoz, chamarBanco, vozAtiva } from "./voz.server";

export async function criarCampanhaIa(userId: string, d: CampanhaIa, conhecimento = "") {
  if (!vozAtiva()) return { ok: false as const, erro: "As ligações ainda não estão ligadas neste painel." };
  const { prontos } = prepararContatos(d.proposito, d.contatos);
  if (!prontos.length) return { ok: false as const, erro: "Nenhum contato da lista pode ser chamado. Confira os telefones e as colunas usadas no texto." };
  const recusa = await autorizarCampanha(userId, { linhaId: d.id_configuracao_sip, telefones: prontos.map((c) => c.telefone), simultaneas: d.simultaneas, adicional: adicionalVoz(d.proposito.voz_id) });
  if (recusa) return { ok: false as const, erro: recusa };
  const id = await chamarBanco<string>("voz_campanha_criar", {
    p_user: userId, p_linha: d.id_configuracao_sip, p_nome: d.nome, p_proposito: d.proposito, p_conhecimento: conhecimento.slice(0, LIMITE_CONHECIMENTO),
    p_simultaneas: d.simultaneas, p_dias: [...new Set(d.dias)].sort(), p_hora_inicio: d.hora_inicio, p_hora_fim: d.hora_fim, p_tentativas: d.tentativas, p_contatos: prontos,
  });
  return { ok: true as const, id, contatos: prontos.length };
}

export const listarCampanhasIa = (userId: string) => chamarBanco<CampanhaResumo[]>("voz_campanhas_listar", { p_user: userId });
export const listarContatosIa = (userId: string, id: string) => chamarBanco<ContatoResumo[]>("voz_campanha_contatos_listar", { p_user: userId, p_campanha: id });

/** Pausar não derruba quem já está em conversa. */
export async function mudarCampanhaIa(userId: string, id: string, status: "ativa" | "pausada") {
  const banco = await bancoVoz();
  const { data, error } = await banco.from("voz_campanhas").select("status").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível mudar a campanha. Tente novamente.");
  if (!data) return { ok: false as const, erro: "Campanha não encontrada." };
  if (data.status === "concluida") return { ok: false as const, erro: "Esta campanha já terminou." };
  const { error: falha } = await banco.from("voz_campanhas").update({ status, motivo: null }).eq("id", id).eq("user_id", userId).in("status", ["ativa", "pausada"]);
  if (falha) throw new Error("Não foi possível mudar a campanha. Tente novamente.");
  return { ok: true as const };
}

/** Quem ainda pode ser chamado, em páginas: o banco devolve no máximo 1000 linhas por vez. */
async function contatosQueFaltam(id: string) {
  const banco = await bancoVoz();
  const todos: LeadCsv[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await banco.from("voz_campanha_contatos").select("nome, telefone, campos").eq("campanha_id", id).in("status", ["pendente", "chamando"]).order("ordem").range(de, de + 999);
    if (error) throw new Error("Não foi possível abrir os contatos da campanha. Tente novamente.");
    todos.push(...((data ?? []) as LeadCsv[]));
    if ((data ?? []).length < 1000) return todos;
  }
}

export async function lerCampanhaIa(userId: string, id: string): Promise<CampanhaParaEditar | null> {
  const { data, error } = await (await bancoVoz()).from("voz_campanhas").select("id, nome, linha_id, proposito, simultaneas, dias, hora_inicio, hora_fim, tentativas").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível abrir a campanha. Tente novamente.");
  if (!data) return null;
  const { linha_id, ...c } = data;
  return { ...c, id_configuracao_sip: linha_id, contatos: await contatosQueFaltam(id) };
}

/** Vale para as próximas ligações; quem já está em conversa não é afetado. */
export async function editarCampanhaIa(userId: string, d: EdicaoCampanhaIa, conhecimento = "") {
  const banco = await bancoVoz();
  const { data, error } = await banco.from("voz_campanhas").select("status").eq("id", d.id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível salvar a campanha. Tente novamente.");
  if (!data) return { ok: false as const, erro: "Campanha não encontrada." };
  if (data.status === "concluida") return { ok: false as const, erro: "Esta campanha já terminou." };
  const { prontos, semCampo } = prepararContatos(d.proposito, await contatosQueFaltam(d.id));
  if (semCampo) return { ok: false as const, erro: `${semCampo} contato(s) da lista não têm uma das colunas usadas no texto. Troque a coluna pelo texto certo.` };
  const recusa = await autorizarCampanha(userId, { linhaId: d.id_configuracao_sip, telefones: prontos.map((c) => c.telefone), simultaneas: d.simultaneas, adicional: adicionalVoz(d.proposito.voz_id) });
  if (recusa) return { ok: false as const, erro: recusa };
  const { error: falha } = await banco.from("voz_campanhas").update({
    nome: d.nome, linha_id: d.id_configuracao_sip, proposito: d.proposito, conhecimento: conhecimento.slice(0, LIMITE_CONHECIMENTO), simultaneas: d.simultaneas,
    dias: [...new Set(d.dias)].sort(), hora_inicio: d.hora_inicio, hora_fim: d.hora_fim, tentativas: d.tentativas,
  }).eq("id", d.id).eq("user_id", userId).in("status", ["ativa", "pausada"]);
  if (falha) throw new Error("Não foi possível salvar a campanha. Tente novamente.");
  // Com menos tentativas, quem já chegou no novo limite não é chamado de novo.
  const { error: sobra } = await banco.from("voz_campanha_contatos").update({ status: "nao_atendeu" }).eq("campanha_id", d.id).eq("status", "pendente").gte("tentativas", d.tentativas);
  if (sobra) throw new Error("A campanha foi salva, mas as tentativas não foram atualizadas. Salve de novo.");
  return { ok: true as const };
}

type Ativa = { id: string; user_id: string; linha_id: string; proposito: Proposito; conhecimento: string; dias: number[]; hora_inicio: number; hora_fim: number; motivo: string | null };
type Tomado = LeadCsv & { id: string; tentativas: number };
/** Motivos que valem para a conta toda: insistir com o próximo contato daria o mesmo erro. */
const PAUSAM = new Set(["saldo", "limite_diario", "plano", "numero", "linha", "tronco", "config"]);

async function chamarContato(c: Ativa, t: Tomado, esperaAtendente?: number) {
  const banco = await bancoVoz();
  const mudarContato = async (v: Record<string, unknown>) => {
    const { error } = await banco.from("voz_campanha_contatos").update(v).eq("id", t.id).eq("status", "chamando");
    if (error) throw new Error(`campanha contato: ${error.message}`);
  };
  const r = await ligarComIa(c.user_id, { ...c.proposito, ...textosDoContato(c.proposito, t), telefone_destino: t.telefone, id_configuracao_sip: c.linha_id }, c.conhecimento, esperaAtendente, async (id) => {
    // Anotada antes de discar: se a rotina parar aqui, ninguém é chamado duas vezes.
    await mudarContato({ chamada_id: id });
    const { error } = await banco.from("voz_chamadas").update({ campanha_id: c.id }).eq("id", id);
    if (error) throw new Error(`campanha chamada: ${error.message}`);
  });
  if (r.ok) {
    if (c.motivo) await banco.from("voz_campanhas").update({ motivo: null }).eq("id", c.id).eq("status", "ativa");
    return;
  }
  // Discagem recusada: a ligação ficou como não atendida, e a conferência marca a nova tentativa.
  if (r.motivo === "discagem") return;
  const semGastar = { tentativas: t.tentativas - 1, chamada_id: null };
  if (r.motivo === "nao_ligar") return mudarContato({ ...semGastar, status: "nao_ligar" });
  if (r.motivo === "destino") return mudarContato({ ...semGastar, status: "falhou" });
  await mudarContato({ ...semGastar, status: "pendente" });
  if (PAUSAM.has(r.motivo)) await banco.from("voz_campanhas").update({ status: "pausada", motivo: r.erro }).eq("id", c.id).eq("status", "ativa");
  else if (r.motivo === "atendente") await banco.from("voz_campanhas").update({ motivo: "O atendente de voz não está respondendo. A campanha continua sozinha quando ele voltar." }).eq("id", c.id).eq("status", "ativa");
}

/** Rotina de cada minuto. */
export async function rodarCampanhas(o: { voltas?: number; intervaloMs?: number; agora?: () => Date; esperaAtendente?: number } = {}) {
  const { voltas = 4, intervaloMs = 15_000, agora = () => new Date(), esperaAtendente } = o;
  if (!vozAtiva()) return { campanhasVoz: 0 };
  const banco = await bancoVoz();
  let total = 0;
  for (let i = 0; i < voltas; i++) {
    if (i) await new Promise((r) => setTimeout(r, intervaloMs));
    await chamarBanco("voz_campanhas_conferir", {});
    const { data, error } = await banco.from("voz_campanhas").select("id, user_id, linha_id, proposito, conhecimento, dias, hora_inicio, hora_fim, motivo").eq("status", "ativa").order("criada_em").limit(200);
    if (error) throw new Error(`campanhas ativas: ${error.message}`);
    const naHora = ((data ?? []) as Ativa[]).filter((c) => dentroDaJanela(c, agora()));
    total = Math.max(total, naHora.length);
    if (!naHora.length) break;
    await Promise.all(naHora.map(async (c) => {
      const tomados = await chamarBanco<Tomado[]>("voz_campanha_tomar", { p_campanha: c.id });
      await Promise.all(tomados.map((t) => chamarContato(c, t, esperaAtendente).catch((e) => console.error("campanha", e instanceof Error ? e.message : e))));
    }));
    await chamarBanco("voz_campanhas_conferir", {});
  }
  return { campanhasVoz: total };
}
