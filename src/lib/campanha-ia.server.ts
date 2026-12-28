// Campanhas da IA: guarda a lista e, a cada minuto, chama os próximos contatos dentro do horário.
import type { LeadCsv } from "./campanha-csv";
import { dentroDaJanela, ehNoite, HORA_MAXIMA, HORA_MINIMA, prepararContatos, proximaManha, textosDoContato, type CampanhaIa, type CampanhaParaEditar, type CampanhaResumo, type ContatoResumo, type EdicaoCampanhaIa, type Proposito } from "./campanha-ia";
import { lerAgente } from "./agente-ligacao.server";
import { adicionalVoz, cortarConhecimento, type QuemFala } from "./ligacao-ia";
import { ligarComIa } from "./ligacao-ia.server";
import { autorizarCampanha, bancoVoz, chamarBanco, vozAtiva } from "./voz.server";

const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6];
/** Começando de noite, vale a escolha da pessoa: a primeira chamada sai na hora. */
const janelaDe = (inicio: Date) => ({ dias: TODOS_OS_DIAS, ...(ehNoite(inicio) ? { hora_inicio: 0, hora_fim: 24 } : { hora_inicio: HORA_MINIMA, hora_fim: HORA_MAXIMA }) });

async function marcarInicio(id: string, inicio: Date) {
  const { error } = await (await bancoVoz()).from("voz_campanha_contatos").update({ proxima_em: inicio.toISOString() }).eq("campanha_id", id).eq("status", "pendente");
  if (error) throw new Error("Não foi possível agendar a campanha. Tente novamente.");
}

export async function criarCampanhaIa(userId: string, d: CampanhaIa, conhecimento = "", agora = new Date()) {
  if (!vozAtiva()) return { ok: false as const, erro: "As ligações ainda não estão ligadas neste painel." };
  const { prontos } = prepararContatos(d.proposito, d.contatos);
  if (!prontos.length) return { ok: false as const, erro: "Nenhum contato da lista pode ser chamado. Confira os telefones e as colunas usadas no texto." };
  const recusa = await autorizarCampanha(userId, { linhaId: d.id_configuracao_sip, telefones: prontos.map((c) => c.telefone), simultaneas: d.simultaneas, adicional: adicionalVoz(d.proposito.voz_id) });
  if (recusa) return { ok: false as const, erro: recusa };
  const inicio = d.inicio === "agora" ? null : new Date(d.inicio);
  const janela = janelaDe(inicio ?? agora);
  // Agendada nasce sem dias, para a rotina não ligar antes de a hora ser marcada.
  const id = await chamarBanco<string>("voz_campanha_criar", {
    p_user: userId, p_linha: d.id_configuracao_sip, p_nome: d.nome, p_proposito: d.proposito, p_conhecimento: cortarConhecimento(conhecimento),
    p_simultaneas: d.simultaneas, p_dias: inicio ? [] : janela.dias, p_hora_inicio: janela.hora_inicio, p_hora_fim: janela.hora_fim, p_tentativas: d.tentativas, p_contatos: prontos,
  });
  if (inicio) {
    const banco = await bancoVoz();
    try {
      await marcarInicio(id, inicio);
      const { error } = await banco.from("voz_campanhas").update({ dias: janela.dias }).eq("id", id);
      if (error) throw new Error("Não foi possível agendar a campanha. Tente novamente.");
    } catch (e) {
      await banco.from("voz_campanhas").delete().eq("id", id);
      throw e;
    }
  }
  return { ok: true as const, id, contatos: prontos.length };
}

/** A hora marcada, enquanto ela não chega. */
async function inicioMarcado(id: string) {
  const { data, error } = await (await bancoVoz()).from("voz_campanha_contatos").select("proxima_em").eq("campanha_id", id).eq("status", "pendente").eq("tentativas", 0).order("proxima_em").limit(1).maybeSingle();
  if (error) throw new Error("Não foi possível ler o início da campanha. Tente novamente.");
  return data && new Date(data.proxima_em) > new Date() ? (data.proxima_em as string) : null;
}
export async function listarCampanhasIa(userId: string): Promise<CampanhaResumo[]> {
  const lista = await chamarBanco<Omit<CampanhaResumo, "inicio">[]>("voz_campanhas_listar", { p_user: userId });
  return Promise.all(lista.map(async (c) => ({ ...c, inicio: c.status !== "concluida" && c.na_fila === c.total ? await inicioMarcado(c.id) : null })));
}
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

async function jaComecou(id: string) {
  const banco = await bancoVoz();
  const de = () => banco.from("voz_campanha_contatos").select("id").eq("campanha_id", id);
  const [a, b] = await Promise.all([de().gte("tentativas", 1).limit(1), de().in("status", ["chamando", "concluido", "nao_atendeu", "nao_ligar", "falhou"]).limit(1)]);
  if (a.error || b.error) throw new Error("Não foi possível abrir a campanha. Tente novamente.");
  return !!(a.data?.length || b.data?.length);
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
  const { data, error } = await (await bancoVoz()).from("voz_campanhas").select("id, nome, linha_id, proposito, simultaneas, tentativas, status").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível abrir a campanha. Tente novamente.");
  if (!data) return null;
  const { linha_id, ...c } = data;
  return { ...c, id_configuracao_sip: linha_id, inicio: await inicioMarcado(id), comecou: await jaComecou(id), contatos: await contatosQueFaltam(id) };
}

/** Vale para as próximas ligações; quem já está em conversa não é afetado. */
export async function editarCampanhaIa(userId: string, d: EdicaoCampanhaIa, conhecimento = "", agora = new Date()) {
  const banco = await bancoVoz();
  const { data, error } = await banco.from("voz_campanhas").select("status").eq("id", d.id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível salvar a campanha. Tente novamente.");
  if (!data) return { ok: false as const, erro: "Campanha não encontrada." };
  if (data.status === "concluida") return { ok: false as const, erro: "Esta campanha já terminou." };
  if (d.inicio && (await jaComecou(d.id))) return { ok: false as const, erro: "A campanha já começou a ligar, então o início não muda mais. Abra a edição de novo." };
  const { prontos, semCampo } = prepararContatos(d.proposito, await contatosQueFaltam(d.id));
  if (semCampo) return { ok: false as const, erro: `${semCampo} contato(s) da lista não têm uma das colunas usadas no texto. Troque a coluna pelo texto certo.` };
  const recusa = await autorizarCampanha(userId, { linhaId: d.id_configuracao_sip, telefones: prontos.map((c) => c.telefone), simultaneas: d.simultaneas, adicional: adicionalVoz(d.proposito.voz_id) });
  if (recusa) return { ok: false as const, erro: recusa };
  const inicio = !d.inicio ? null : d.inicio === "agora" ? agora : new Date(d.inicio);
  // "Agora" usa o relógio de verdade: é ele que o banco compara.
  if (inicio) await marcarInicio(d.id, d.inicio === "agora" ? new Date() : inicio);
  const { error: falha } = await banco.from("voz_campanhas").update({
    nome: d.nome, linha_id: d.id_configuracao_sip, proposito: d.proposito, conhecimento: cortarConhecimento(conhecimento), simultaneas: d.simultaneas,
    tentativas: d.tentativas, ...(inicio ? janelaDe(inicio) : {}),
  }).eq("id", d.id).eq("user_id", userId).in("status", ["ativa", "pausada"]);
  if (falha) throw new Error("Não foi possível salvar a campanha. Tente novamente.");
  // Com menos tentativas, quem já chegou no novo limite não é chamado de novo.
  const { error: sobra } = await banco.from("voz_campanha_contatos").update({ status: "nao_atendeu" }).eq("campanha_id", d.id).eq("status", "pendente").gte("tentativas", d.tentativas);
  if (sobra) throw new Error("A campanha foi salva, mas as tentativas não foram atualizadas. Salve de novo.");
  return { ok: true as const };
}

type Ativa = { id: string; user_id: string; linha_id: string; proposito: Proposito & { agente?: QuemFala }; conhecimento: string; dias: number[]; hora_inicio: number; hora_fim: number; motivo: string | null };
type Tomado = LeadCsv & { id: string; tentativas: number };
/** Motivos que valem para a conta toda: insistir com o próximo contato daria o mesmo erro. */
const PAUSAM = new Set(["saldo", "limite_diario", "plano", "numero", "linha", "tronco", "config"]);

/** A campanha usa o agente como ele está agora. Excluído, vale a cópia guardada; sem conseguir ler, dá erro e a rodada espera. */
async function comAgenteAtual(c: Ativa): Promise<Ativa> {
  const id = c.proposito.id_assistente, a = id ? await lerAgente(c.user_id, id) : null;
  return a ? { ...c, conhecimento: a.prompt, proposito: { ...c.proposito, ...a.voz, agente: a.agente } } : c;
}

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
      // Campanha começada de noite: só a primeira chamada sai nesse horário; nova tentativa, só de manhã.
      if (ehNoite(agora())) {
        const manha = proximaManha(agora()).toISOString();
        const { error: adiar } = await banco.from("voz_campanha_contatos").update({ proxima_em: manha }).eq("campanha_id", c.id).eq("status", "pendente").gte("tentativas", 1).lt("proxima_em", manha);
        if (adiar) return console.error("campanha noite", adiar.message);
      }
      const atual = await comAgenteAtual(c).catch((e) => console.error("campanha agente", e instanceof Error ? e.message : e));
      if (!atual) return;
      const tomados = await chamarBanco<Tomado[]>("voz_campanha_tomar", { p_campanha: c.id });
      await Promise.all(tomados.map((t) => chamarContato(atual, t, esperaAtendente).catch((e) => console.error("campanha", e instanceof Error ? e.message : e))));
    }));
    await chamarBanco("voz_campanhas_conferir", {});
  }
  return { campanhasVoz: total };
}
