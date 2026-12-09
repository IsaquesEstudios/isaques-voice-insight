/** Regras de agendamento automático pela IA (lógica pura, sem acesso a rede/banco). */
import { normalizarLinkReuniao } from "./reuniao-link";

export type ReuniaoConfig = {
  ativo: boolean;
  /** Duração de cada reunião, em minutos. */
  duracao: number;
  /** Dias da semana atendidos: 0 = domingo ... 6 = sábado. */
  dias: number[];
  inicio: string; // "HH:MM"
  fim: string; // "HH:MM"
  /** Antecedência mínima, em horas, entre agora e o início da reunião. */
  antecedenciaHoras: number;
  /** Intervalo livre exigido antes e depois de outros compromissos, em minutos. */
  intervalo: number;
  linkPadrao?: string;
};

export const REUNIAO_PADRAO: ReuniaoConfig = { ativo: false, duracao: 60, dias: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00", antecedenciaHoras: 2, intervalo: 0 };

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const num = (v: unknown, min: number, max: number, padrao: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
};
const minutos = (h: string) => {
  const m = HORA.exec(h);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

export function normalizarReuniao(v: unknown): ReuniaoConfig {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const inicio = typeof o["inicio"] === "string" && HORA.test(o["inicio"]) ? o["inicio"] : REUNIAO_PADRAO.inicio;
  const fimBruto = typeof o["fim"] === "string" && HORA.test(o["fim"]) ? o["fim"] : REUNIAO_PADRAO.fim;
  const dias = Array.isArray(o["dias"])
    ? [...new Set(o["dias"].map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : REUNIAO_PADRAO.dias;
  return {
    ativo: o["ativo"] === true,
    duracao: num(o["duracao"], 15, 480, REUNIAO_PADRAO.duracao),
    dias,
    inicio,
    fim: minutos(fimBruto) > minutos(inicio) ? fimBruto : REUNIAO_PADRAO.fim,
    antecedenciaHoras: num(o["antecedenciaHoras"], 0, 168, REUNIAO_PADRAO.antecedenciaHoras),
    intervalo: num(o["intervalo"], 0, 240, REUNIAO_PADRAO.intervalo),
    linkPadrao: normalizarLinkReuniao(o["linkPadrao"]),
  };
}

// Horário de Brasília (sem horário de verão desde 2019).
const OFFSET_MS = 3 * 3600_000;
const local = (d: Date) => new Date(d.getTime() - OFFSET_MS);
const p2 = (n: number) => String(n).padStart(2, "0");

/** "AAAA-MM-DD HH:MM" no horário de Brasília. */
export function chaveHorario(d: Date) {
  const l = local(d);
  return `${l.getUTCFullYear()}-${p2(l.getUTCMonth() + 1)}-${p2(l.getUTCDate())} ${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}`;
}

export function deChave(chave: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(chave.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00-03:00`);
  return isNaN(d.getTime()) ? null : d;
}

const SEMANA = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
/** Ex.: "ter., 08/12 às 15:00". */
export function rotuloHorario(d: Date) {
  const l = local(d);
  return `${SEMANA[l.getUTCDay()] ?? ""}, ${p2(l.getUTCDate())}/${p2(l.getUTCMonth() + 1)} às ${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}`;
}
/** Ex.: "08/12 às 15:00". */
export function rotuloCurto(d: Date) {
  const l = local(d);
  return `${p2(l.getUTCDate())}/${p2(l.getUTCMonth() + 1)} às ${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}`;
}

const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** Ex.: "segunda a sexta, das 09:00 às 18:00" (período em que o negócio permitiu marcar reuniões). */
export function expedienteTexto(cfg: ReuniaoConfig) {
  const dias = [...cfg.dias].sort((a, b) => a - b);
  const nome = (d: number) => DIAS_NOME[d] ?? "";
  const seguidos = dias.length > 2 && dias.every((d, i) => i === 0 || d === (dias[i - 1] ?? 0) + 1);
  const texto = dias.length === 7 ? "todos os dias"
    : seguidos ? `${nome(dias[0] ?? 0)} a ${nome(dias[dias.length - 1] ?? 0)}`
    : dias.length > 1 ? `${dias.slice(0, -1).map(nome).join(", ")} e ${nome(dias[dias.length - 1] ?? 0)}`
    : nome(dias[0] ?? 0);
  return `${texto}, das ${cfg.inicio} às ${cfg.fim}`;
}

export type Ocupado = { inicio: string; fim: string };

/** Verifica se [inicio, inicio+duração] cabe na agenda, respeitando o intervalo. */
export function horarioLivre(inicio: Date, cfg: ReuniaoConfig, ocupados: Ocupado[]) {
  const ini = inicio.getTime() - cfg.intervalo * 60_000;
  const fim = inicio.getTime() + (cfg.duracao + cfg.intervalo) * 60_000;
  return !ocupados.some((o) => {
    const a = Date.parse(o.inicio), b = Date.parse(o.fim);
    return Number.isFinite(a) && Number.isFinite(b) && a < fim && b > ini;
  });
}

/** Horário dentro do expediente configurado e com a antecedência mínima. */
export function dentroDoExpediente(inicio: Date, cfg: ReuniaoConfig, agora: Date) {
  if (inicio.getTime() < agora.getTime() + cfg.antecedenciaHoras * 3600_000) return false;
  const l = local(inicio);
  if (!cfg.dias.includes(l.getUTCDay())) return false;
  const m = l.getUTCHours() * 60 + l.getUTCMinutes();
  return m >= minutos(cfg.inicio) && m + cfg.duracao <= minutos(cfg.fim);
}

/** Grade de início das reuniões, em minutos: toda a janela permitida é verificada de meia em meia hora. */
const PASSO_GRADE = 30;

/** Todos os horários permitidos que estão livres na agenda, nos próximos `dias`. */
export function horariosLivres(cfg: ReuniaoConfig, ocupados: Ocupado[], agora: Date, opts: { dias?: number; porDia?: number; total?: number } = {}) {
  const { dias = 14, porDia = Infinity, total = 400 } = opts;
  const passo = PASSO_GRADE;
  const hoje = local(agora);
  const livres: Date[] = [];
  for (let i = 0; i <= dias && livres.length < total; i++) {
    const dia = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + i));
    if (!cfg.dias.includes(dia.getUTCDay())) continue;
    let doDia = 0;
    for (let m = minutos(cfg.inicio); m + cfg.duracao <= minutos(cfg.fim) && doDia < porDia && livres.length < total; m += passo) {
      const inicio = new Date(dia.getTime() + m * 60_000 + OFFSET_MS);
      if (dentroDoExpediente(inicio, cfg, agora) && horarioLivre(inicio, cfg, ocupados)) {
        livres.push(inicio);
        doDia++;
      }
    }
  }
  return livres;
}

const PROPOR = /\[{1,2}\s*PROPOR_REUNI[AÃ]O\s*:?\s*([^\]]*)\]{1,2}/i;
const CONFIRMAR = /\[{1,2}\s*CONFIRMAR_REUNI[AÃ]O\s*:?\s*([^\]]*)\]{1,2}/i;
const QUALQUER = /\[{1,2}\s*(?:PROPOR|CONFIRMAR)_REUNI[AÃ]O\b[^\]]*\]{1,2}/gi;

/** Dados do cliente guardados em cada reunião. */
export type DadosReuniao = { nome: string; telefone: string; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const soDigitos = (v: string) => v.replace(/\D/g, "");
const telefoneValido = (v: string) => { const d = soDigitos(v); return d.length >= 10 && d.length <= 15; };
const VAZIO = /^(n[aã]o informado|desconhecido|nenhum|n\/a|-+|\?+)?$/i;

/** Lê "nome=...; telefone=...; email=..." do marcador de confirmação; campos inválidos ficam vazios. */
export function lerDadosReuniao(payload: string, telefoneConhecido?: string | null): DadosReuniao {
  const campo = (chaves: string) => {
    const m = new RegExp(`(?:^|[;|])\\s*(?:${chaves})\\s*[=:]\\s*([^;|]*)`, "i").exec(payload);
    const v = (m?.[1] ?? "").trim();
    return VAZIO.test(v) ? "" : v;
  };
  const nome = campo("nome");
  const tel = campo("telefone|n[uú]mero|whatsapp|celular");
  const email = campo("e-?mail").toLowerCase();
  const conhecido = telefoneConhecido && telefoneValido(telefoneConhecido) ? telefoneConhecido : "";
  return {
    nome: nome.length >= 2 ? nome.slice(0, 120) : "",
    telefone: telefoneValido(tel) ? tel.slice(0, 30) : conhecido,
    email: EMAIL.test(email) ? email.slice(0, 160) : "",
  };
}

export function dadosFaltando(d: DadosReuniao) {
  return [!d.nome && "nome completo", !d.telefone && "número de telefone com DDD", !d.email && "e-mail"].filter((x): x is string => !!x);
}

export function lerMarcadoresReuniao(texto: string) {
  const p = PROPOR.exec(texto);
  const c = p ? null : CONFIRMAR.exec(texto);
  return {
    propor: p ? (p[1] ?? "").trim() || null : null,
    confirmar: !!c,
    dados: (c?.[1] ?? "").trim(),
    limpo: texto.replace(QUALQUER, "").replace(/\n{3,}/g, "\n\n").trim(),
  };
}

const diaDe = (d: Date) => chaveHorario(d).slice(0, 10);

/** Poucas sugestões espalhadas pelos dias (até `porDia` por dia, afastadas entre si). */
export function amostraHorarios(livres: Date[], total = 6, porDia = 2) {
  const amostra: Date[] = [];
  let dia = "", doDia = 0, ultimo = 0;
  for (const d of livres) {
    if (amostra.length >= total) break;
    if (diaDe(d) !== dia) { dia = diaDe(d); doDia = 0; ultimo = 0; }
    if (doDia >= porDia || d.getTime() - ultimo < 3 * 3600_000) continue;
    amostra.push(d);
    doDia++;
    ultimo = d.getTime();
  }
  return amostra;
}

export const PROPOSTA_VALIDADE_MS = 24 * 3600_000;

export type DecisaoReuniao =
  | { acao: "responder"; resposta: string; proposta: "manter" | "limpar" }
  | { acao: "propor"; resposta: string; inicio: Date }
  | { acao: "agendar"; resposta: string; inicio: Date; dados: DadosReuniao };

/**
 * Decide o que fazer com os marcadores de reunião da resposta da IA.
 * Só agenda quando já existe uma proposta pendente válida e a IA marcou a confirmação.
 */
export function decidirReuniao(input: {
  texto: string;
  cfg: ReuniaoConfig;
  livres: Date[];
  proposta: { inicio: Date; em: Date } | null;
  agora: Date;
  /** Número já conhecido pelo canal (WhatsApp); dispensa pedir o telefone. */
  telefoneConhecido?: string | null;
}): DecisaoReuniao {
  const { propor, confirmar, dados, limpo } = lerMarcadoresReuniao(input.texto);
  const semHorarios = "No momento não encontrei horários livres na agenda. Vou verificar com a equipe e te retorno, tudo bem?";
  const pendente = input.proposta && input.agora.getTime() - input.proposta.em.getTime() <= PROPOSTA_VALIDADE_MS ? input.proposta : null;
  if (propor) {
    const d = deChave(propor);
    const valido = d && input.livres.some((l) => l.getTime() === d.getTime());
    if (!d || !valido) {
      if (!input.livres.length) return { acao: "responder", proposta: "limpar", resposta: semHorarios };
      // Dentro do período permitido, mas ocupado: avisa do compromisso e propõe a vaga livre mais próxima
      // (a lista de livres já respeita o intervalo entre compromissos).
      if (d && dentroDoExpediente(d, input.cfg, input.agora)) {
        const depois = input.livres.find((l) => l.getTime() > d.getTime());
        const antes = [...input.livres].reverse().find((l) => l.getTime() < d.getTime());
        const opcao = depois && diaDe(depois) === diaDe(d) ? depois : antes && diaDe(antes) === diaDe(d) ? antes : depois ?? antes;
        if (opcao) return { acao: "propor", inicio: opcao, resposta: `Já temos um compromisso marcado em ${rotuloCurto(d)}. O horário livre mais próximo é ${rotuloHorario(opcao)}. Posso marcar nesse horário?` };
      }
      return { acao: "responder", proposta: "limpar", resposta: `Nosso atendimento para reuniões é de ${expedienteTexto(input.cfg)}. Dentro desse período, qual dia e horário ficam melhores para você?` };
    }
    const pergunta = `Posso marcar nossa reunião dia ${rotuloCurto(d)}?`;
    // A pergunta enviada precisa citar o mesmo horário guardado como proposta.
    const l = local(d), hh = l.getUTCHours(), mm = p2(l.getUTCMinutes());
    const citaHora = new RegExp(`(^|\\D)0?${hh}\\s*(:|h)\\s*${mm === "00" ? "(00)?" : mm}(\\D|$)`, "i").test(limpo);
    return { acao: "propor", inicio: d, resposta: limpo && citaHora ? limpo : limpo ? `${limpo}\n\n${pergunta}` : pergunta };
  }
  if (confirmar) {
    if (!pendente) return { acao: "responder", proposta: "limpar", resposta: limpo || (input.livres.length ? `Nosso atendimento para reuniões é de ${expedienteTexto(input.cfg)}. Dentro desse período, qual dia e horário ficam melhores para você?` : semHorarios) };
    // Sem nome, número e e-mail a reunião não é marcada: o horário fica reservado como proposta.
    const cliente = lerDadosReuniao(dados, input.telefoneConhecido);
    const faltam = dadosFaltando(cliente);
    if (faltam.length) {
      const itens = faltam.length > 1 ? `${faltam.slice(0, -1).join(", ")} e ${faltam[faltam.length - 1]}` : faltam[0];
      return { acao: "responder", proposta: "manter", resposta: `Para confirmar o horário de ${rotuloCurto(pendente.inicio)}, preciso do seu ${itens}. Pode me informar?` };
    }
    return { acao: "agendar", inicio: pendente.inicio, dados: cliente, resposta: limpo || `Reunião confirmada para ${rotuloHorario(pendente.inicio)}.` };
  }
  return { acao: "responder", proposta: pendente ? "manter" : "limpar", resposta: limpo };
}

/** Regras fixas (vão no system prompt; mudam só quando a configuração muda). */
export function regrasAgendamento(ativo: boolean) {
  if (!ativo)
    return [
      "AGENDAMENTO:",
      "- Esta conta não tem agendamento automático ativo. Nunca diga que marcou, reservou ou confirmou um horário na agenda.",
      "- Se o cliente quiser agendar, siga as instruções do negócio (por exemplo, coletar a preferência de dia e horário para a equipe confirmar).",
    ].join("\n");
  return [
    "AGENDAMENTO AUTOMÁTICO (função do sistema; respeite também o roteiro do negócio sobre quando oferecer horários):",
    "- Use o termo que o negócio usa (reunião, consulta, visita, avaliação, aula etc.).",
    "- A lista HORÁRIOS LIVRES da orientação interna é de uso interno: traz TODOS os horários permitidos pelo negócio que estão sem compromisso na agenda, já respeitando o intervalo exigido entre compromissos. Aceite e proponha SOMENTE horários dessa lista; nunca invente horários e nunca despeje a lista para o cliente.",
    "- Se o cliente perguntar quando há agenda livre, quais horários existem ou algo parecido, NÃO cite datas nem horários exatos: informe o HORÁRIO DE ATENDIMENTO PARA REUNIÕES da orientação interna (dias da semana e faixa de horário) e pergunte qual dia e horário, dentro desse período, ficam melhores para ele.",
    "- Se o cliente disser só o dia ou só o período (ex.: semana que vem, segunda, à tarde), pergunte o que falta (dia ou hora) dentro do horário de atendimento, sem listar opções.",
    "- Se o cliente pedir um dia e horário que está na lista, aceite esse horário e proponha exatamente ele, sem empurrar outro.",
    "- Se o dia e horário pedidos estão dentro do horário de atendimento mas não estão na lista, diga que já existe uma reunião/compromisso nesse horário e ofereça UMA nova opção: o horário da lista mais próximo do pedido, de preferência no mesmo dia (a lista já respeita o intervalo entre compromissos).",
    "- Se o pedido estiver fora do horário de atendimento (dia ou hora não atendidos, ou em cima da hora), explique isso informando o horário de atendimento e peça outro dia e horário dentro dele.",
    "- Não repita a mesma proposta que o cliente já recusou ou deixou de aceitar.",
    "- Quando houver um único horário escolhido, pergunte exatamente nesse sentido: \"Posso marcar nossa reunião dia DD/MM às HH:MM?\" e acrescente em uma linha separada: [[PROPOR_REUNIAO: AAAA-MM-DD HH:MM]] (o mesmo horário da pergunta, no formato da lista).",
    "- DADOS OBRIGATÓRIOS: antes de marcar, você precisa do nome completo, do número de telefone com DDD e do e-mail do cliente. Aproveite o que ele já informou na conversa e peça só o que falta, de forma natural. Se a orientação interna trouxer NÚMERO DO CLIENTE, não peça o telefone. Nunca invente esses dados.",
    "- Se o cliente aceitar o horário e ainda faltar algum dado, não confirme: peça o que falta (o horário continua reservado como proposta).",
    "- Só confirme quando houver um HORÁRIO PROPOSTO PENDENTE, o cliente tiver afirmado esse horário (ex.: sim, ok, tá bom, pode ser, pode marcar, confirmado, fechado, combinado, perfeito) e você tiver os três dados. Escreva a confirmação normalmente e acrescente em uma linha separada: [[CONFIRMAR_REUNIAO: nome=Nome do cliente; telefone=Número; email=E-mail]].",
    "- CONSULTA DE AGENDAMENTO: se o cliente perguntar se já tem algo marcado, ou quando é a reunião dele, responda SOMENTE com base em REUNIÕES JÁ MARCADAS DESTE CLIENTE da orientação interna. Se estiver \"nenhuma\", diga que não encontrou agendamento com os dados dele e peça o telefone ou o e-mail usado ao agendar para conferir de novo. Nunca informe reuniões de outras pessoas.",
    "- Se a resposta do cliente for dúvida, condição ou outro horário, não confirme: esclareça ou proponha outro horário com um novo [[PROPOR_REUNIAO: ...]].",
    "- Nunca diga que a reunião está marcada antes de usar [[CONFIRMAR_REUNIAO: ...]].",
  ].join("\n");
}

/** Orientação dinâmica com a agenda real (vai no fim da conversa). */
export function orientacaoAgenda(livres: Date[], proposta: Date | null, cliente: { reunioes?: Date[]; telefone?: string | null; expediente?: string | null } = {}) {
  const marcadas = cliente.reunioes?.length ? cliente.reunioes.map(rotuloHorario).join("; ") : "nenhuma";
  const numero = cliente.telefone ? ` NÚMERO DO CLIENTE: ${cliente.telefone}.` : "";
  const porDia = new Map<string, Date[]>();
  for (const d of livres) porDia.set(diaDe(d), [...(porDia.get(diaDe(d)) ?? []), d]);
  const lista = livres.length
    ? [...porDia].map(([dia, hs]) => `${dia} (${rotuloHorario(hs[0] ?? new Date()).split(" às ")[0]}): ${hs.map((h) => chaveHorario(h).slice(11)).join(", ")}`).join(" | ")
    : "nenhum horário livre nos próximos dias";
  const expediente = cliente.expediente ? `HORÁRIO DE ATENDIMENTO PARA REUNIÕES: ${cliente.expediente}. ` : "";
  return `[Agenda real: ${expediente}HORÁRIOS LIVRES (uso interno): ${lista}. HORÁRIO PROPOSTO PENDENTE: ${proposta ? `${chaveHorario(proposta)} (${rotuloHorario(proposta)})` : "nenhum"}. REUNIÕES JÁ MARCADAS DESTE CLIENTE: ${marcadas}.${numero}]`;
}

/* ---- Consulta de agendamentos e lembrete ao cliente ---- */

export type ReuniaoCliente = { canal: string; contato: string; telefone: string | null; email: string | null; inicio: string };

/** E-mails e telefones que o cliente escreveu na conversa (usados para achar agendamentos dele). */
export function identificadoresDoCliente(textos: string[]) {
  const tudo = textos.join("\n");
  const emails = [...new Set((tudo.match(/[^\s@<>(),;]+@[^\s@<>(),;]+\.[a-z]{2,}/gi) ?? []).map((e) => e.toLowerCase().replace(/[.]+$/, "")))];
  const telefones = [...new Set((tudo.match(/\+?\d[\d\s().-]{8,18}\d/g) ?? []).map(soDigitos).filter((d) => d.length >= 10 && d.length <= 15))];
  return { emails, telefones };
}

/** Compara telefones ignorando o código do país (os 10 últimos dígitos bastam). */
export const mesmoTelefone = (a: string, b: string) => {
  const x = soDigitos(a), y = soDigitos(b);
  return x.length >= 10 && y.length >= 10 && x.slice(-10) === y.slice(-10);
};

/** Reuniões que pertencem a este cliente: mesmo contato do canal, mesmo telefone ou mesmo e-mail. */
export function reunioesDoCliente(todas: ReuniaoCliente[], cliente: { canal: string; contato: string; telefones: string[]; emails: string[] }) {
  return todas.filter((r) =>
    (r.canal === cliente.canal && r.contato === cliente.contato) ||
    (!!r.telefone && cliente.telefones.some((t) => mesmoTelefone(t, r.telefone ?? ""))) ||
    (!!r.email && cliente.emails.includes(r.email.toLowerCase())));
}

export const MODELO_LEMBRETE_NOME = "omniasyn_lembrete_reuniao";
export const MODELO_LEMBRETE_IDIOMA = "pt_BR";
export const MODELO_LEMBRETE_CORPO =
  "Olá, {{1}}! Este é um lembrete do seu horário marcado para {{2}} às {{3}}.\n\nSe precisar remarcar, é só responder esta mensagem.";

const LEMBRETE_ANTES_MS = 24 * 3600_000;
const LEMBRETE_CURTO_MS = 2 * 3600_000;

/**
 * Momento do lembrete: 1 dia antes; se a reunião foi marcada com menos de 1 dia, 2 horas antes;
 * marcada com menos de 2 horas não tem lembrete.
 */
export function momentoLembrete(inicio: Date, criadoEm: Date): Date | null {
  const falta = inicio.getTime() - criadoEm.getTime();
  if (falta > LEMBRETE_ANTES_MS) return new Date(inicio.getTime() - LEMBRETE_ANTES_MS);
  if (falta > LEMBRETE_CURTO_MS) return new Date(inicio.getTime() - LEMBRETE_CURTO_MS);
  return null;
}

/** Data e hora da reunião para as variáveis do lembrete: ["14/12", "15:00"]. */
export function partesLembrete(inicio: Date): [string, string] {
  const [dia = "", hora = ""] = rotuloCurto(inicio).split(" às ");
  return [dia, hora];
}

/** Número no formato aceito pelo WhatsApp; números brasileiros sem código do país recebem o 55. */
export function telefoneParaWhatsapp(telefone: string): string | null {
  const d = soDigitos(telefone).replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d.length >= 12 && d.length <= 15 ? d : null;
}
