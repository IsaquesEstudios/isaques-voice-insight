import { describe, expect, test } from "bun:test";
import { expedienteTexto, identificadoresDoCliente, momentoLembrete, reunioesDoCliente, telefoneParaWhatsapp, amostraHorarios, decidirReuniao, deChave, horariosLivres, orientacaoAgenda, lerMarcadoresReuniao, normalizarReuniao, regrasAgendamento } from "./agenda-ia";

const cfg = normalizarReuniao({ ativo: true, duracao: 60, dias: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00", antecedenciaHoras: 2, intervalo: 0 });
// Segunda-feira, 07/12/2026, 08:00 em Brasília.
const agora = new Date("2026-12-07T08:00:00-03:00");
const chave = (d) => d.toISOString();

describe("horários livres", () => {
  test("nunca oferece horários fora do expediente, dos dias ou da antecedência", () => {
    const livres = horariosLivres(cfg, [], agora, { porDia: 20, total: 200 });
    expect(livres.length).toBeGreaterThan(0);
    for (const d of livres) {
      const l = new Date(d.getTime() - 3 * 3600_000);
      expect([1, 2, 3, 4, 5]).toContain(l.getUTCDay());
      expect(l.getUTCHours()).toBeGreaterThanOrEqual(9);
      expect(l.getUTCHours() * 60 + l.getUTCMinutes() + 60).toBeLessThanOrEqual(18 * 60);
      expect(d.getTime()).toBeGreaterThanOrEqual(agora.getTime() + 2 * 3600_000);
    }
    expect(chave(livres[0])).toBe(chave(new Date("2026-12-07T10:00:00-03:00")));
  });

  test("respeita compromissos já ocupados na agenda", () => {
    const ocupados = [{ inicio: "2026-12-07T10:30:00-03:00", fim: "2026-12-07T11:30:00-03:00" }];
    const livres = horariosLivres(cfg, ocupados, agora, { porDia: 20, total: 200 }).map(chave);
    expect(livres).not.toContain(chave(new Date("2026-12-07T10:00:00-03:00")));
    expect(livres).not.toContain(chave(new Date("2026-12-07T11:00:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-07T12:00:00-03:00")));
  });
});

describe("grade completa da agenda", () => {
  // Terça-feira, 08/12/2026, 13:10 em Brasília, sem antecedência e com 30 min de intervalo.
  const cfgClara = normalizarReuniao({ ativo: true, duracao: 60, dias: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00", antecedenciaHoras: 0, intervalo: 30 });
  const agoraClara = new Date("2026-12-08T13:10:00-03:00");

  test("oferece todos os horários permitidos da semana seguinte, não só o primeiro", () => {
    const livres = horariosLivres(cfgClara, [], agoraClara).map(chave);
    expect(livres).toContain(chave(new Date("2026-12-14T09:00:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-14T13:30:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-14T17:00:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-18T15:00:00-03:00")));
    expect(livres).not.toContain(chave(new Date("2026-12-13T13:30:00-03:00")));
  });

  test("só retira o que já está agendado, com o intervalo", () => {
    const ocupados = [{ inicio: "2026-12-14T13:30:00-03:00", fim: "2026-12-14T14:30:00-03:00" }];
    const livres = horariosLivres(cfgClara, ocupados, agoraClara).map(chave);
    expect(livres).not.toContain(chave(new Date("2026-12-14T13:30:00-03:00")));
    expect(livres).not.toContain(chave(new Date("2026-12-14T14:30:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-14T11:00:00-03:00")));
    expect(livres).toContain(chave(new Date("2026-12-14T15:00:00-03:00")));
  });

  test("aceita o horário que o cliente pediu quando ele está livre", () => {
    const livres = horariosLivres(cfgClara, [], agoraClara);
    const d = decidirReuniao({ texto: "Posso marcar nossa reunião dia 14/12 às 13:30?\n[[PROPOR_REUNIAO: 2026-12-14 13:30]]", cfg: cfgClara, livres, proposta: null, agora: agoraClara });
    expect(d.acao).toBe("propor");
    expect(chave(d.inicio)).toBe(chave(new Date("2026-12-14T13:30:00-03:00")));
  });

  test("a orientação lista os horários agrupados por dia e as sugestões variam os dias", () => {
    const livres = horariosLivres(cfgClara, [], agoraClara);
    const texto = orientacaoAgenda(livres, null);
    expect(texto).toContain("2026-12-14 (seg., 14/12): 09:00, 09:30");
    expect(texto).toContain("13:30");
    const dias = new Set(amostraHorarios(livres).map((h) => chave(h).slice(0, 10)));
    expect(dias.size).toBeGreaterThanOrEqual(3);
  });
});

describe("confirmação em duas etapas", () => {
  const livres = horariosLivres(cfg, [], agora);
  const alvo = new Date("2026-12-07T10:00:00-03:00");

  test("propor guarda o horário e pergunta ao cliente", () => {
    const d = decidirReuniao({ texto: "Ótimo!\n[[PROPOR_REUNIAO: 2026-12-07 10:00]]", cfg, livres, proposta: null, agora });
    expect(d.acao).toBe("propor");
    expect(d.resposta).toContain("Posso marcar nossa reunião dia 07/12 às 10:00?");
    expect(d.resposta).not.toContain("[[");
  });

  test("horário inventado fora da lista não vira proposta", () => {
    const d = decidirReuniao({ texto: "Posso marcar às 03:00?\n[[PROPOR_REUNIAO: 2026-12-08 03:00]]", cfg, livres, proposta: null, agora });
    expect(d.acao).toBe("responder");
  });

  test("confirmação sem proposta pendente não agenda", () => {
    const d = decidirReuniao({ texto: "Combinado!\n[[CONFIRMAR_REUNIAO]]", cfg, livres, proposta: null, agora });
    expect(d.acao).toBe("responder");
  });

  test("confirmação com proposta pendente agenda o horário proposto", () => {
    const d = decidirReuniao({ texto: "Perfeito, reunião marcada!\n[[CONFIRMAR_REUNIAO: nome=Ana Lima; telefone=(14) 99104-6258; email=ana@exemplo.com]]", cfg, livres, proposta: { inicio: alvo, em: agora }, agora });
    expect(d.acao).toBe("agendar");
    expect(d.acao === "agendar" && d.dados).toEqual({ nome: "Ana Lima", telefone: "(14) 99104-6258", email: "ana@exemplo.com" });
    expect(d.acao === "agendar" && chave(d.inicio)).toBe(chave(alvo));
  });

  test("proposta vencida há mais de 24h não agenda", () => {
    const d = decidirReuniao({ texto: "Ok\n[[CONFIRMAR_REUNIAO]]", cfg, livres, proposta: { inicio: alvo, em: new Date(agora.getTime() - 25 * 3600_000) }, agora });
    expect(d.acao).toBe("responder");
  });

  test("sem marcador, nada é agendado", () => {
    const d = decidirReuniao({ texto: "Claro, qual dia prefere?", cfg, livres, proposta: { inicio: alvo, em: agora }, agora });
    expect(d.acao).toBe("responder");
  });
});

describe("função desligada", () => {
  test("as regras de agenda desligada proíbem dizer que marcou e não citam os marcadores", () => {
    const r = regrasAgendamento(false);
    expect(r).not.toContain("PROPOR_REUNIAO");
    expect(r).toContain("Nunca diga que marcou");
  });
  test("configuração ausente fica desligada", () => {
    expect(normalizarReuniao(null).ativo).toBe(false);
  });
  test("marcadores são lidos e removidos do texto", () => {
    const m = lerMarcadoresReuniao("Oi\n[[PROPOR_REUNIAO: 2026-12-07 10:00]]");
    expect(m.propor).toBe("2026-12-07 10:00");
    expect(m.limpo).toBe("Oi");
    expect(deChave("2026-12-07 10:00")?.toISOString()).toBe("2026-12-07T13:00:00.000Z");
  });
});

describe("dados do cliente e lembrete", () => {
  const livres = horariosLivres(cfg, [], agora);
  const proposta = { inicio: livres[0], em: agora };

  test("sem nome, número e e-mail a reunião não é marcada e o horário continua proposto", () => {
    const d = decidirReuniao({ texto: "Reunião confirmada!\n[[CONFIRMAR_REUNIAO]]", cfg, livres, proposta, agora });
    expect(d.acao).toBe("responder");
    expect(d.acao === "responder" && d.proposta).toBe("manter");
    expect(d.resposta).toContain("nome completo");
    expect(d.resposta).toContain("e-mail");
    expect(d.resposta).not.toContain("confirmada");
  });

  test("e-mail inválido não vale como dado", () => {
    const d = decidirReuniao({ texto: "Ok\n[[CONFIRMAR_REUNIAO: nome=Ana Lima; telefone=14991046258; email=não informado]]", cfg, livres, proposta, agora });
    expect(d.acao).toBe("responder");
    expect(d.resposta).toContain("e-mail");
    expect(d.resposta).not.toContain("telefone");
  });

  test("no WhatsApp o número do contato dispensa pedir o telefone", () => {
    const d = decidirReuniao({ texto: "Ok\n[[CONFIRMAR_REUNIAO: nome=Ana Lima; email=ana@exemplo.com]]", cfg, livres, proposta, agora, telefoneConhecido: "+5514991046258" });
    expect(d.acao).toBe("agendar");
    expect(d.acao === "agendar" && d.dados.telefone).toBe("+5514991046258");
  });

  test("acha a reunião do cliente pelo contato, telefone ou e-mail, e nunca a de outra pessoa", () => {
    const todas = [
      { canal: "Instagram", contato: "111", telefone: "+55 14 99104-6258", email: "ana@exemplo.com", inicio: "2026-12-14T18:00:00Z" },
      { canal: "WhatsApp", contato: "5511988887777", telefone: "+5511988887777", email: "outro@exemplo.com", inicio: "2026-12-15T18:00:00Z" },
    ];
    const ids = identificadoresDoCliente(["meu email é Ana@Exemplo.com.", "meu numero é (14) 99104-6258"]);
    expect(ids.emails).toEqual(["ana@exemplo.com"]);
    expect(reunioesDoCliente(todas, { canal: "Instagram", contato: "111", telefones: [], emails: [] }).length).toBe(1);
    expect(reunioesDoCliente(todas, { canal: "WhatsApp", contato: "999", telefones: ids.telefones, emails: [] })[0].contato).toBe("111");
    expect(reunioesDoCliente(todas, { canal: "WhatsApp", contato: "999", telefones: [], emails: ids.emails })[0].contato).toBe("111");
    expect(reunioesDoCliente(todas, { canal: "Instagram", contato: "222", telefones: [], emails: [] })).toEqual([]);
  });

  test("a orientação informa as reuniões já marcadas do cliente", () => {
    expect(orientacaoAgenda(livres, null, { reunioes: [new Date("2026-12-14T15:00:00-03:00")] })).toContain("REUNIÕES JÁ MARCADAS DESTE CLIENTE: seg., 14/12 às 15:00");
    expect(orientacaoAgenda(livres, null)).toContain("REUNIÕES JÁ MARCADAS DESTE CLIENTE: nenhuma");
  });

  test("lembrete sai 1 dia antes; marcada com menos de 1 dia, 2 horas antes; com menos de 2 horas, não sai", () => {
    const inicio = new Date("2026-12-14T15:00:00-03:00");
    expect(momentoLembrete(inicio, new Date("2026-12-08T10:00:00-03:00")).toISOString()).toBe(new Date("2026-12-13T15:00:00-03:00").toISOString());
    expect(momentoLembrete(inicio, new Date("2026-12-14T09:00:00-03:00")).toISOString()).toBe(new Date("2026-12-14T13:00:00-03:00").toISOString());
    expect(momentoLembrete(inicio, new Date("2026-12-14T14:00:00-03:00"))).toBeNull();
  });

  test("número brasileiro sem código do país recebe o 55", () => {
    expect(telefoneParaWhatsapp("(14) 99104-6258")).toBe("5514991046258");
    expect(telefoneParaWhatsapp("+55 14 99104-6258")).toBe("5514991046258");
    expect(telefoneParaWhatsapp("123")).toBeNull();
  });
});

describe("comportamento padrão ao combinar o horário", () => {
  const cfg = normalizarReuniao({ ativo: true, duracao: 60, dias: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00", antecedenciaHoras: 0, intervalo: 30 });
  const agora = new Date("2026-12-11T12:00:00-03:00");
  const ocupados = [{ inicio: "2026-12-14T14:00:00-03:00", fim: "2026-12-14T15:00:00-03:00" }];
  const livres = horariosLivres(cfg, ocupados, agora);

  test("informa o período de atendimento em vez de datas exatas", () => {
    expect(expedienteTexto(cfg)).toBe("segunda a sexta, das 09:00 às 18:00");
    expect(expedienteTexto({ ...cfg, dias: [1, 3, 5] })).toBe("segunda, quarta e sexta, das 09:00 às 18:00");
    expect(orientacaoAgenda(livres, null, { expediente: expedienteTexto(cfg) })).toContain("HORÁRIO DE ATENDIMENTO PARA REUNIÕES: segunda a sexta, das 09:00 às 18:00");
    expect(regrasAgendamento(true)).toContain("NÃO cite datas nem horários exatos");
  });

  test("horário já ocupado: avisa do compromisso e propõe a próxima vaga respeitando o intervalo", () => {
    const d = decidirReuniao({ texto: "Posso marcar dia 14/12 às 14:00?\n[[PROPOR_REUNIAO: 2026-12-14 14:00]]", cfg, livres, proposta: null, agora });
    expect(d.acao).toBe("propor");
    expect(d.resposta).toContain("Já temos um compromisso marcado em 14/12 às 14:00");
    // compromisso termina 15:00 + 30 min de intervalo = 15:30
    expect(d.inicio.toISOString()).toBe(new Date("2026-12-14T15:30:00-03:00").toISOString());
  });

  test("pedido fora do período permitido: informa o atendimento e pergunta dia e hora", () => {
    const d = decidirReuniao({ texto: "Ok\n[[PROPOR_REUNIAO: 2026-12-13 10:00]]", cfg, livres, proposta: null, agora });
    expect(d.acao).toBe("responder");
    expect(d.resposta).toContain("segunda a sexta, das 09:00 às 18:00");
    expect(d.resposta).not.toMatch(/\d{2}\/\d{2}/);
  });
});
