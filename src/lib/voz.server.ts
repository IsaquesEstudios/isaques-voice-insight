// Plano de voz: quem pode ligar, quanto custa e quando a ligação precisa cair.
// Enquanto VOZ_ATIVA não for "1" no servidor, nada aqui interfere nas ligações.
import { statusLibera } from "./acesso";
import { deleteLivekitRoom, getLivekitEnv, lerTelefone, listarTelefonesDaSala, listLivekitRoomNames, removeLivekitParticipant, type LivekitEnv, type LivekitTelefone } from "./livekit.server";
import { lerResultadoIa, PREFIXO_ATENDENTE } from "./ligacao-ia";
import { PLANO_VOZ } from "./planos";
import { classificarNumero, LIMITE_SIMULTANEAS, precoMinuto, REAL, type TipoTarifa } from "./voz-tarifas";
import { precoDaVoz } from "./vozes-atendente";

// As tabelas do banco externo não constam nos tipos gerados.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const bancoVoz = async () => (await import("@/integrations/supabase/chat-db.server")).chatDb as any;
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export const vozAtiva = () => process.env["VOZ_ATIVA"] === "1";
/** A compra de número só abre com a operadora e o endereço de recebimento configurados. */
export const vendaDeNumerosAtiva = () => vozAtiva() && process.env["VOZ_NUMEROS_ATIVOS"] === "1" && !!process.env["TELNYX_API_KEY"] && !!process.env["LIVEKIT_SIP_ENDPOINT"];

export async function chamarBanco<T>(funcao: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await bancoVoz()).rpc(funcao, args);
  if (error) throw new Error(`${funcao}: ${error.message}`);
  return data as T;
}

export type ResumoVoz = { saldo: number; reservado: number; limite_diario: number; isento: boolean; gasto_hoje: number; segundos_mes: number };
export const resumoVoz = (userId: string) => chamarBanco<ResumoVoz>("voz_resumo", { p_user: userId });

export async function temPlanoVoz(userId: string): Promise<boolean> {
  const { ambienteCobranca } = await import("./acesso.server");
  const { data, error } = await (await bancoVoz()).from("assinaturas").select("status, current_period_end")
    .eq("user_id", userId).eq("price_id", PLANO_VOZ).eq("environment", ambienteCobranca());
  if (error) throw new Error("Não foi possível conferir seu plano. Tente novamente.");
  return ((data ?? []) as { status: string; current_period_end: string | null }[]).some((l) => statusLibera(l.status, l.current_period_end));
}

type Linha = { user_id: string; telefone: string };
const lerLinha = (l: Record<string, unknown> | undefined): Linha | null => l ? { user_id: String(l["user_id"]), telefone: digitos(l["telefone_associado"]) } : null;

/** De qual conta é esta linha: pelo número e, se ele não vier, pelo tronco. */
async function linhaDaChamada(numero: string, tronco: string): Promise<Linha | null> {
  const consulta = async (coluna: string, valores: string[]) => {
    const { data, error } = await (await bancoVoz()).from("configuracoes_sip").select("user_id, telefone_associado").in(coluna, valores).limit(2);
    if (error) throw new Error("Não foi possível identificar a linha da ligação.");
    return (data ?? []) as Record<string, unknown>[];
  };
  const d = digitos(numero);
  if (d) {
    const achadas = await consulta("telefone_associado", [d, `+${d}`]);
    if (achadas.length) return lerLinha(achadas[0]);
  }
  if (!tronco) return null;
  const achadas = await consulta("livekit_trunk_id", [tronco]);
  // Tronco usado por mais de uma conta não diz de quem é a ligação.
  return achadas.length === 1 ? lerLinha(achadas[0]) : null;
}

/** Situação do número na conta: contratado no painel, suspenso por falta de pagamento ou do próprio cliente. */
async function situacaoNumero(userId: string, telefone: string): Promise<"painel" | "suspenso" | "proprio"> {
  const { data, error } = await (await bancoVoz()).from("voz_numeros").select("status").eq("user_id", userId)
    .eq("numero", `+${telefone}`).in("status", ["ativo", "suspenso", "cancelado"]);
  if (error) throw new Error("Não foi possível conferir o número. Tente novamente.");
  const status = ((data ?? []) as { status: string }[]).map((n) => n.status);
  return status.includes("ativo") ? "painel" : status.length ? "suspenso" : "proprio";
}

const MOTIVOS: Record<string, string> = {
  plano: "As ligações fazem parte do Plano Omniasyn Voz. Contrate em Cobrança.",
  numero: "Este número está suspenso por falta de pagamento. Recarregue o saldo em Cobrança.",
  destino: "Só é possível ligar para telefones fixos e celulares do Brasil.",
  saldo: "Saldo de ligações insuficiente. Recarregue por Pix em Cobrança.",
  limite_diario: "O limite diário de gasto com ligações foi atingido. Você pode alterá-lo em Cobrança.",
  simultaneas: `Sua conta já está com ${LIMITE_SIMULTANEAS} ligações em andamento. Aguarde uma delas terminar.`,
};
const recusa = (motivo: string) => ({ ok: false as const, motivo, erro: MOTIVOS[motivo] ?? "Não foi possível iniciar a ligação." });

/** Preço do minuto quando a Recepcionista IA atende a linha, conforme a voz escolhida. Null = linha sem IA. */
async function precoRecepcionista(userId: string, telefone: string): Promise<number | null> {
  const { data, error } = await (await bancoVoz()).from("atendentes_ia").select("usar_ia, voz_id").eq("user_id", userId).in("telefone", [telefone, `+${telefone}`]).limit(1);
  if (error) throw new Error("Não foi possível conferir a Recepcionista IA. Tente novamente.");
  const c = ((data ?? []) as { usar_ia: boolean; voz_id: string | null }[])[0];
  return c?.usar_ia ? precoDaVoz(c.voz_id) : null;
}

/** Regras comuns a toda ligação; devolve o preço do minuto. */
async function avaliar(userId: string, linha: string, tarifa: TipoTarifa | null) {
  if (!tarifa) return recusa("destino");
  const resumo = await resumoVoz(userId);
  if (resumo.isento) return { ok: true as const, preco: 0, isento: true };
  const [plano, situacao] = await Promise.all([temPlanoVoz(userId), situacaoNumero(userId, linha)]);
  if (!plano) return recusa("plano");
  if (situacao === "suspenso") return recusa("numero");
  const comIa = tarifa === "receber" ? await precoRecepcionista(userId, linha) : null;
  return { ok: true as const, isento: false, preco: comIa ?? precoMinuto({ tarifa, linhaPropria: situacao === "proprio", segundosMes: resumo.segundos_mes }) };
}

type Abertura = { ok: boolean; motivo?: string; id: string; minutos: number | null };
const DURACAO_MAXIMA = 3600;

export type Autorizacao = { ok: true; id: string; maxSegundos: number } | ReturnType<typeof recusa>;

/** Antes de discar: confere plano, destino, saldo e limites, e reserva o primeiro minuto. Null = controle desligado. */
export async function autorizarLigacao(userId: string, o: { linhaId: string; destino: string; origem: "pc" | "ia"; sala?: string; identidade?: string; adicional?: number; objetivo?: string }): Promise<Autorizacao | null> {
  if (!vozAtiva()) return null;
  const { data, error } = await (await bancoVoz()).from("configuracoes_sip").select("user_id, telefone_associado").eq("id", o.linhaId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível conferir a linha. Tente novamente.");
  const linha = lerLinha(data ?? undefined);
  if (!linha) return { ok: false, motivo: "linha", erro: "Número de origem não encontrado nesta conta." };
  const regra = await avaliar(userId, linha.telefone, classificarNumero(o.destino));
  if (!regra.ok) return regra;
  const r = await chamarBanco<Abertura>("voz_iniciar", {
    p_user: userId, p_sala: o.sala ?? `pendente:${crypto.randomUUID()}`, p_identidade: o.identidade ?? "", p_direcao: "saida",
    p_numero: digitos(o.destino), p_origem: o.origem, p_preco: regra.isento ? 0 : regra.preco + (o.adicional ?? 0), p_limite: LIMITE_SIMULTANEAS,
  });
  if (!r.ok) return recusa(r.motivo ?? "");
  if (o.objetivo) {
    const { error: falha } = await (await bancoVoz()).from("voz_chamadas").update({ objetivo: o.objetivo }).eq("id", r.id);
    if (falha) console.error("voz objetivo", falha.message);
  }
  return { ok: true, id: r.id, maxSegundos: r.minutos === null ? DURACAO_MAXIMA : Math.min(DURACAO_MAXIMA, Number(r.minutos) * 60) };
}

/** Conferência geral antes de criar a campanha; cada ligação é conferida de novo na hora de discar. */
export async function autorizarCampanha(userId: string, o: { linhaId: string; telefones: string[]; simultaneas: number; adicional?: number }): Promise<string | null> {
  if (!vozAtiva()) return null;
  if (o.simultaneas > LIMITE_SIMULTANEAS) return `Escolha até ${LIMITE_SIMULTANEAS} ligações ao mesmo tempo.`;
  const fora = o.telefones.filter((t) => !classificarNumero(t)).length;
  if (fora) return `${fora} contato(s) da lista não são telefones fixos ou celulares do Brasil. Corrija a lista e tente de novo.`;
  const { data, error } = await (await bancoVoz()).from("configuracoes_sip").select("user_id, telefone_associado").eq("id", o.linhaId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Não foi possível conferir a linha. Tente novamente.");
  const linha = lerLinha(data ?? undefined);
  if (!linha) return "Número de origem não encontrado nesta conta.";
  const regra = await avaliar(userId, linha.telefone, o.telefones.some((t) => classificarNumero(t) === "celular") ? "celular" : "fixo");
  if (!regra.ok) return regra.erro;
  const preco = regra.isento ? 0 : regra.preco + (o.adicional ?? 0);
  const r = await resumoVoz(userId);
  if (r.saldo - r.reservado < preco) return MOTIVOS["saldo"]!;
  if (preco > 0 && r.limite_diario - r.gasto_hoje - r.reservado < preco) return MOTIVOS["limite_diario"]!;
  return null;
}

/** O servidor de ligação só informa a sala depois de discar. Se o aviso do LiveKit chegou antes, já está certo. */
export async function informarSala(id: string, sala: string) {
  const { error } = await (await bancoVoz()).from("voz_chamadas").update({ sala }).eq("id", id).like("sala", "pendente:%");
  if (error) console.error("voz sala", error.message);
}

export const encerrarChamada = (id: string, fim = new Date()) => chamarBanco<number>("voz_encerrar", { p_id: id, p_fim: fim.toISOString() });

type Chamada = { id: string; sala: string; identidade: string; criada_em: string; visto_em: string; atendida_em: string | null };
const COLUNAS = "id, sala, identidade, criada_em, visto_em, atendida_em";

/** O atendente humano que entrou numa ligação da IA. */
const ehRedirecionamento = (sala: string, identidade: string) => sala.startsWith("ligacao-ia-") && identidade.startsWith(PREFIXO_ATENDENTE);

/** Encerra a ligação que a conta não pode pagar. No redirecionamento, cai só o telefone do atendente. */
async function derrubar(env: LivekitEnv, sala: string, identidade: string, id?: string) {
  if (ehRedirecionamento(sala, identidade)) await removeLivekitParticipant(env, sala, identidade);
  else await deleteLivekitRoom(env, sala);
  if (id) await encerrarChamada(id);
}

/** Registra o atendimento pelo horário informado pelo LiveKit; sem ele, vale o momento em que foi visto em conversa. */
async function marcarAtendimento(id: string, t: LivekitTelefone) {
  const exato = Number(t.atributos["lk.sip.answerTime"] ?? 0);
  if (!exato && t.atributos["sip.callStatus"] !== "active") return;
  await gravarAtendimento(id, new Date(exato || Date.now()));
}

async function gravarAtendimento(id: string, em: Date) {
  const { error } = await (await bancoVoz()).from("voz_chamadas").update({ atendida_em: em.toISOString() }).eq("id", id).eq("status", "aberta").is("atendida_em", null);
  if (error) throw new Error(`voz atendimento: ${error.message}`);
}

/** A conversa com o atendente entra no custo da campanha que originou a ligação. */
async function copiarCampanha(sala: string, identidade: string) {
  const banco = await bancoVoz();
  const { data, error } = await banco.from("voz_chamadas").select("campanha_id").eq("sala", sala).eq("origem", "ia").limit(1).maybeSingle();
  // Sem a tabela de campanhas ou sem campanha, a ligação segue igual.
  if (error || !data?.campanha_id) return;
  const { error: falha } = await banco.from("voz_chamadas").update({ campanha_id: data.campanha_id }).eq("sala", sala).eq("identidade", identidade);
  if (falha) console.error("voz campanha do atendente", falha.message);
}

/** Associa o telefone da sala à conta. Derruba a ligação quando a conta não pode pagar por ela. */
async function registrarTelefone(env: LivekitEnv, sala: string, t: LivekitTelefone): Promise<Chamada | null> {
  const a = t.atributos;
  const linha = await linhaDaChamada(a["sip.trunkPhoneNumber"] ?? "", a["sip.trunkID"] ?? "");
  if (!linha) { console.warn("voz: ligação sem linha cadastrada", sala); return null; }
  const entrada = !!a["sip.ruleID"];
  const numero = digitos(a["sip.phoneNumber"]);
  const banco = await bancoVoz();
  const ler = async () => {
    const { data, error } = await banco.from("voz_chamadas").select(`${COLUNAS}, status`).eq("sala", sala).eq("identidade", t.identity).maybeSingle();
    if (error) throw new Error(`voz chamada: ${error.message}`);
    return data as (Chamada & { status: string }) | null;
  };
  const existente = await ler();
  if (existente) return existente.status === "aberta" ? existente : null;
  const redirecionada = ehRedirecionamento(sala, t.identity);
  const regra = await avaliar(linha.user_id, linha.telefone, entrada ? "receber" : classificarNumero(numero));
  const r = regra.ok
    ? await chamarBanco<Abertura>("voz_iniciar", { p_user: linha.user_id, p_sala: sala, p_identidade: t.identity, p_direcao: entrada ? "entrada" : "saida", p_numero: numero, p_origem: entrada ? "recepcao" : redirecionada ? "redirecionamento" : "ia", p_preco: regra.preco })
    : regra;
  if (!r.ok) {
    console.warn("voz: ligação recusada", r.motivo);
    await derrubar(env, sala, t.identity);
    return null;
  }
  if (redirecionada) await copiarCampanha(sala, t.identity);
  return ler();
}

/** Folga entre uma conferência e outra: o dinheiro precisa cobrir a conversa até a próxima. */
const FOLGA = 20;

/** Uma conferência da sala: registra, marca atendimento, reserva o próximo minuto e derruba sem saldo. */
async function conferirSala(env: LivekitEnv, sala: string, abertas: Chamada[]) {
  const presentes = await listarTelefonesDaSala(env, sala);
  for (const t of presentes) {
    const c = await registrarTelefone(env, sala, t);
    if (!c) continue;
    await marcarAtendimento(c.id, t);
    const inicio = c.atendida_em ? new Date(c.atendida_em).getTime() : Number(t.atributos["lk.sip.answerTime"] ?? 0) || Date.now();
    const coberta = await chamarBanco<boolean>("voz_reservar", { p_id: c.id, p_segundos: Math.max(0, (Date.now() - inicio) / 1000) + FOLGA });
    if (!coberta) await derrubar(env, sala, t.identity, c.id);
  }
  const aqui = new Set(presentes.map((t) => t.identity));
  for (const c of abertas) {
    // Registro recém-criado ainda pode estar discando; depois disso, telefone ausente é ligação encerrada.
    if (aqui.has(c.identidade) || Date.now() - new Date(c.criada_em).getTime() < 90_000) continue;
    if (!c.identidade && presentes.length) continue;
    await encerrarChamada(c.id, new Date(c.visto_em));
  }
}

async function chamadasAbertas(): Promise<Chamada[]> {
  const { data, error } = await (await bancoVoz()).from("voz_chamadas").select(COLUNAS).eq("status", "aberta").order("criada_em").limit(500);
  if (error) throw new Error(`voz abertas: ${error.message}`);
  return (data ?? []) as Chamada[];
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Rotina de cada minuto: acha ligações que os avisos perderam e acompanha as que estão em andamento. */
export async function acompanharLigacoes(voltas = 4, intervaloMs = 15_000) {
  if (!vozAtiva()) return { ligacoes: 0 };
  const env = getLivekitEnv();
  let total = 0;
  for (let i = 0; i < voltas; i++) {
    if (i) await esperar(intervaloMs);
    const abertas = await chamadasAbertas();
    const salas = new Set(abertas.map((c) => c.sala));
    // Reuniões em vídeo e testes no navegador não têm telefone.
    if (!i) for (const s of await listLivekitRoomNames(env)) if (!/^(reuniao|omnia)-/.test(s)) salas.add(s);
    total = Math.max(total, salas.size);
    const fila = [...salas];
    await Promise.all(Array.from({ length: Math.min(8, fila.length) }, async () => {
      for (let s = fila.shift(); s !== undefined; s = fila.shift()) {
        const sala = s;
        await conferirSala(env, sala, abertas.filter((c) => c.sala === sala)).catch((e) => console.error("voz conferir", e instanceof Error ? e.message : e));
      }
    }));
    if (!salas.size) break;
  }
  await chamarBanco<number>("voz_renovar_numeros", {}).catch((e) => console.error("voz numeros", e instanceof Error ? e.message : e));
  return { ligacoes: total };
}

/** Aviso do LiveKit: entrada e saída do telefone na sala, e quem abriu o áudio. */
export async function receberAvisoLivekit(env: LivekitEnv, aviso: Record<string, unknown>) {
  if (!vozAtiva()) return;
  const evento = String(aviso["event"] ?? "");
  const sala = String((aviso["room"] as { name?: unknown } | undefined)?.name ?? "");
  if (!sala) return;
  const banco = await bancoVoz();
  const fim = new Date(Number(aviso["createdAt"] ?? aviso["created_at"] ?? 0) * 1000 || Date.now());

  if (evento === "room_finished") {
    const { data, error } = await banco.from("voz_chamadas").select(COLUNAS).eq("sala", sala).eq("status", "aberta");
    if (error) throw new Error(`voz sala encerrada: ${error.message}`);
    for (const c of (data ?? []) as Chamada[]) await encerrarChamada(c.id, fim);
    const ia = sala.startsWith("ligacao-ia-") ? lerResultadoIa((aviso["room"] as { metadata?: unknown }).metadata) : null;
    if (ia) {
      const { error: falha } = await banco.from("voz_chamadas").update(ia).eq("sala", sala).eq("origem", "ia");
      if (falha) throw new Error(`voz resultado: ${falha.message}`);
    }
    return;
  }
  if (evento === "track_published") {
    // O LiveKit atende a ligação recebida quando alguém além do telefone abre o áudio; este aviso só traz a identidade.
    if (/^(reuniao|omnia)-/.test(sala)) return;
    const quem = String((aviso["participant"] as { identity?: unknown } | undefined)?.identity ?? "");
    const recebida = (await listarTelefonesDaSala(env, sala)).find((t) => t.atributos["sip.ruleID"]);
    if (!recebida || !quem || quem === recebida.identity) return;
    const c = await registrarTelefone(env, sala, recebida);
    if (c) await gravarAtendimento(c.id, fim);
    return;
  }
  const telefone = lerTelefone(aviso["participant"]);
  if (!telefone) return;
  if (evento === "participant_joined") {
    const c = await registrarTelefone(env, sala, telefone);
    if (!c) return;
    await marcarAtendimento(c.id, telefone);
    // Ligações recebidas são atendidas em poucos segundos: confere logo, sem esperar a rotina do minuto.
    const { emSegundoPlano } = await import("./segundo-plano.server");
    if (telefone.atributos["sip.ruleID"]) await emSegundoPlano(esperar(5_000).then(() => conferirSala(env, sala, [])).catch((e) => console.error("voz recebida", e instanceof Error ? e.message : e)));
  } else if (evento === "participant_left" && !/^(MIGRATION|8)$/.test(telefone.motivoSaida)) {
    // Registra também quando o aviso de entrada se perdeu, para a ligação não ficar sem cobrança.
    const c = await registrarTelefone(env, sala, telefone);
    if (!c) return;
    await marcarAtendimento(c.id, telefone);
    await encerrarChamada(c.id, fim);
  }
}

/** Pix confirmado pela Stripe vira saldo, uma única vez por pagamento. */
export async function creditarRecarga(sessao: { id?: string; payment_status?: string; amount_total?: number | null; currency?: string | null; metadata?: Record<string, string> | null }) {
  if (sessao.metadata?.["tipo"] !== "voz_recarga" || sessao.payment_status !== "paid") return;
  const userId = sessao.metadata["userId"];
  if (!userId || !sessao.id || sessao.currency !== "brl" || !sessao.amount_total) throw new Error("Recarga sem conta ou valor.");
  await chamarBanco("voz_lancar", { p_user: userId, p_tipo: "recarga", p_valor: sessao.amount_total * (REAL / 100), p_referencia: `recarga:${sessao.id}`, p_descricao: "Recarga por Pix" });
}

/** Pix devolvido ao cliente sai do saldo. */
export async function estornarRecarga(cobranca: { id?: string; amount_refunded?: number; metadata?: Record<string, string> | null }, anterior?: { amount_refunded?: number }) {
  if (cobranca.metadata?.["tipo"] !== "voz_recarga" || !cobranca.metadata["userId"]) return;
  const total = cobranca.amount_refunded ?? 0;
  const valor = total - (anterior?.amount_refunded ?? 0);
  if (valor <= 0) return;
  await chamarBanco("voz_devolver_recarga", { p_user: cobranca.metadata["userId"], p_valor: valor * (REAL / 100), p_referencia: `devolucao:${cobranca.id}:${total}` });
}
