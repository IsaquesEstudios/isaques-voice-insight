import { beforeEach, expect, mock, test } from "bun:test";

const escritas = [];
let googleConectado = false;
const eventosGoogle = [];
mock.module("@/integrations/supabase/chat-db.server", () => ({
  chatDb: { from: (tabela) => {
    const consulta = { select: () => consulta, eq: () => consulta, lt: () => consulta, gt: () => consulta,
      limit: async () => ({ data: [], error: null }),
      insert: async (linha) => { escritas.push({ tabela, linha }); return { error: null }; } };
    return consulta;
  } },
}));
mock.module("./google-agenda.server", () => ({
  listarGoogle: async () => [], tokenGoogle: async () => googleConectado ? { token: "test", calendarId: "primary" } : null,
  criarGoogle: async (_userId, evento) => { eventosGoogle.push(evento); },
}));
const { registrarReuniao, respostaResultado } = await import("./agenda-ia.server");
const { normalizarReuniao } = await import("./agenda-ia");
const cfg = normalizarReuniao({ ativo: true, linkPadrao: "https://meet.google.com/abc-defg-hij" });
const inicio = new Date(Date.now() + 7 * 86400000);
const input = { userId: "dono-teste", cfg, inicio, contatoNome: "Cliente", contato: "5511999999999", canal: "WhatsApp", agenteNome: "Assistente", contatoId: "5511999999999", dados: { nome: "Cliente", telefone: "5511999999999", email: "cliente@example.com" } };
beforeEach(() => { escritas.length = 0; eventosGoogle.length = 0; googleConectado = false; });

test("sem Google guarda a sala na reunião da conta e envia na confirmação", async () => {
  const resultado = await registrarReuniao(input);
  expect(resultado).toBe("agendado-local");
  expect(escritas.find((e) => e.tabela === "agenda_eventos").linha).toMatchObject({ user_id: "dono-teste", descricao: expect.stringContaining("Link da reunião: https://meet.google.com/abc-defg-hij") });
  expect(escritas.find((e) => e.tabela === "reunioes_clientes").linha.user_id).toBe("dono-teste");
  expect(respostaResultado(resultado, "Confirmado.", inicio, [], cfg.linkPadrao)).toContain(cfg.linkPadrao);
});

test("com Google não usa a sala padrão de fallback", async () => {
  googleConectado = true;
  const resultado = await registrarReuniao(input);
  expect(resultado).toBe("agendado");
  expect(eventosGoogle).toHaveLength(1);
  expect(eventosGoogle[0].descricao).not.toContain(cfg.linkPadrao);
  expect(respostaResultado(resultado, "Confirmado.", inicio, [], cfg.linkPadrao)).toBe("Confirmado.");
});

test("falha ou horário ocupado não envia link como reunião confirmada", () => {
  expect(respostaResultado("falhou", "Confirmado.", inicio, [], cfg.linkPadrao)).not.toContain(cfg.linkPadrao);
  expect(respostaResultado("ocupado", "Confirmado.", inicio, [], cfg.linkPadrao)).not.toContain(cfg.linkPadrao);
});