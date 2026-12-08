/** Regras de agendamento automático pela IA (lógica pura, sem acesso a rede/banco). */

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
const CONFIRMAR = /\[{1,2}\s*CONFIRMAR_REUNI[AÃ]O\s*\]{1,2}/i;
const QUALQUER = /\[{1,2}\s*(?:PROPOR|CONFIRMAR)_REUNI[AÃ]O\b[^\]]*\]{1,2}/gi;

export function lerMarcadoresReuniao(texto: string) {
  const p = PROPOR.exec(texto);
  return {
    propor: p ? (p[1] ?? "").trim() || null : null,
    confirmar: !p && CONFIRMAR.test(texto),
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
  | { acao: "agendar"; resposta: string; inicio: Date };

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
}): DecisaoReuniao {
  const { propor, confirmar, limpo } = lerMarcadoresReuniao(input.texto);
  const lista = () => amostraHorarios(input.livres).map(rotuloHorario).join("; ");
  const semHorarios = "No momento não encontrei horários livres na agenda. Vou verificar com a equipe e te retorno, tudo bem?";
  const pendente = input.proposta && input.agora.getTime() - input.proposta.em.getTime() <= PROPOSTA_VALIDADE_MS ? input.proposta : null;
  if (propor) {
    const d = deChave(propor);
    const valido = d && input.livres.some((l) => l.getTime() === d.getTime());
    if (!d || !valido) {
      return { acao: "responder", proposta: "limpar", resposta: input.livres.length ? `Tenho estes horários livres: ${lista()}. Qual fica melhor para você?` : semHorarios };
    }
    const pergunta = `Posso marcar nossa reunião dia ${rotuloCurto(d)}?`;
    // A pergunta enviada precisa citar o mesmo horário guardado como proposta.
    const l = local(d), hh = l.getUTCHours(), mm = p2(l.getUTCMinutes());
    const citaHora = new RegExp(`(^|\\D)0?${hh}\\s*(:|h)\\s*${mm === "00" ? "(00)?" : mm}(\\D|$)`, "i").test(limpo);
    return { acao: "propor", inicio: d, resposta: limpo && citaHora ? limpo : limpo ? `${limpo}\n\n${pergunta}` : pergunta };
  }
  if (confirmar) {
    if (!pendente) return { acao: "responder", proposta: "limpar", resposta: limpo || (input.livres.length ? `Tenho estes horários livres: ${lista()}. Qual fica melhor para você?` : semHorarios) };
    return { acao: "agendar", inicio: pendente.inicio, resposta: limpo || `Reunião confirmada para ${rotuloHorario(pendente.inicio)}.` };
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
    "- A lista HORÁRIOS LIVRES da orientação interna traz TODOS os horários permitidos pelo negócio que estão sem compromisso na agenda, dia a dia. Ofereça e aceite SOMENTE horários dessa lista; nunca invente horários.",
    "- Se o cliente pedir um dia e horário que está na lista, aceite esse horário e proponha exatamente ele, sem empurrar outro.",
    "- Se o cliente pedir um dia ou período sem horário (ex.: semana que vem, segunda, à tarde), ofereça 2 ou 3 opções desse dia ou período e pergunte qual prefere, sem propor um horário ainda.",
    "- Se o horário pedido não estiver na lista, diga que ele não está disponível e ofereça os mais próximos do mesmo dia; se o dia não estiver na lista, explique que não há atendimento ou vaga nesse dia e ofereça os dias mais próximos.",
    "- Não repita a mesma proposta que o cliente já recusou ou deixou de aceitar.",
    "- Quando houver um único horário escolhido, pergunte exatamente nesse sentido: \"Posso marcar nossa reunião dia DD/MM às HH:MM?\" e acrescente em uma linha separada: [[PROPOR_REUNIAO: AAAA-MM-DD HH:MM]] (o mesmo horário da pergunta, no formato da lista).",
    "- Só use [[CONFIRMAR_REUNIAO]] quando houver um HORÁRIO PROPOSTO PENDENTE e a última mensagem do cliente afirmar esse horário (ex.: sim, ok, tá bom, pode ser, pode marcar, confirmado, fechado, combinado, perfeito). Escreva a confirmação normalmente e acrescente o marcador em uma linha separada.",
    "- Se a resposta do cliente for dúvida, condição ou outro horário, não confirme: esclareça ou proponha outro horário com um novo [[PROPOR_REUNIAO: ...]].",
    "- Nunca diga que a reunião está marcada antes de usar [[CONFIRMAR_REUNIAO]].",
  ].join("\n");
}

/** Orientação dinâmica com a agenda real (vai no fim da conversa). */
export function orientacaoAgenda(livres: Date[], proposta: Date | null) {
  const porDia = new Map<string, Date[]>();
  for (const d of livres) porDia.set(diaDe(d), [...(porDia.get(diaDe(d)) ?? []), d]);
  const lista = livres.length
    ? [...porDia].map(([dia, hs]) => `${dia} (${rotuloHorario(hs[0] ?? new Date()).split(" às ")[0]}): ${hs.map((h) => chaveHorario(h).slice(11)).join(", ")}`).join(" | ")
    : "nenhum horário livre nos próximos dias";
  return `[Agenda real: HORÁRIOS LIVRES: ${lista}. HORÁRIO PROPOSTO PENDENTE: ${proposta ? `${chaveHorario(proposta)} (${rotuloHorario(proposta)})` : "nenhum"}.]`;
}
