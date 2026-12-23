import { afterAll, beforeEach, expect, mock, test } from "bun:test";
const notificacoes = { ...(await import("./notificacoes-atendimento.server")) };
afterAll(() => { mock.module("./notificacoes-atendimento.server", () => notificacoes); });
let jaCumprimentou, anterior, duplicado, manual, falhaIa, falhaMeta, resposta, statuses, enviados, caminhos, historico;
const conta = { user_id: "owner", fb_id: "ig", page_id: "page", token_ciphertext: "encrypted", ia_automatica: true, ia_agent_id: "agent" };
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: (table) => {
  let update;
  const result = () => ({ error: null, data: table === "facebook_conexoes" ? [conta] : [] });
  const q = {
    select: () => q, or: () => q, limit: () => q,
    eq: (key, value) => { if (key === "user_id") expect(value).toBe("owner"); return q; },
    insert: () => { if (duplicado) return Promise.resolve({ error: { code: "23505" } }); return q; }, update: (value) => { update = value; return q; }, upsert: () => q,
    maybeSingle: async () => ({ error: null, data: table === "facebook_conexoes" ? conta : table === "facebook_direct_controles" ? { manual } : table === "whatsapp_ai_credentials" ? { gemini_api_key_ciphertext: "encrypted" } : { name: "Assistente", assuntos: [] } }),
    then: (resolve) => { if (update) statuses.push(update.status); return Promise.resolve(result()).then(resolve); },
  };
  return q;
} } }));
mock.module("@/lib/whatsapp-ai.server", () => ({ decryptApiKey: async () => "secret-not-logged", generateGeminiReply: async (input) => {
  historico = input.history; jaCumprimentou = input.jaCumprimentou;
  if (falhaIa) throw new Error("secret-provider-response");
  return resposta;
} }));
class ErroMetaDirect extends Error { constructor(status) { super("safe"); this.status = status; } }
mock.module("./facebook-direct.server", () => ({ ErroMetaDirect, graphDirect: async (path, _token, body) => {
  caminhos.push(path);
  if (body) { if (falhaMeta) throw new ErroMetaDirect("failed_permission"); enviados.push(body); return { message_id: "reply" }; }
  const messages = { data: [...(anterior ? [anterior] : []), { id: "old", from: { id: "client" }, message: "Anterior", created_time: new Date(Date.now() - 60000).toISOString() }] };
  if (path.includes("/conversations?")) return { data: [
    { id: "wrong", participants: { data: [{ id: "other" }] }, messages: { data: [] } },
    { id: "correct", participants: { data: [{ id: "client" }] }, messages },
  ] };
  return { messages };
} }));
const avisos = [];
mock.module("./notificacoes-atendimento.server", () => ({ ...notificacoes, notificarTransferenciaDirect: async (_db, input) => { avisos.push(input); } }));
mock.module("./openai-reserva.server", () => ({ chaveReservaOpenAi: async () => null }));
const { processarEventosDirect } = await import("./facebook-direct-ai.server");
beforeEach(() => { anterior = null; duplicado = false; manual = false; falhaIa = false; falhaMeta = false; resposta = "Olá!"; statuses = []; enviados = []; caminhos = []; historico = []; });
const entradas = () => [{ id: "ig", messaging: [{ sender: { id: "client" }, recipient: { id: "ig" }, timestamp: Date.now() - 1000, message: { mid: "new", text: "Oi" } }] }];

test("responde ao contato certo sem filtro user_id inválido e sem descartar evento ainda ausente na Graph", async () => {
  await processarEventosDirect(entradas());
  expect(caminhos.every((path) => !path.includes("user_id="))).toBe(true);
  expect(caminhos.some((path) => path.startsWith("/correct?"))).toBe(true);
  expect(historico.at(-1)).toEqual({ direcao: "entrada", texto: "Oi" });
  expect(enviados).toEqual([{ recipient: { id: "client" }, messaging_type: "RESPONSE", message: { text: "Olá!" } }]);
  expect(statuses).toEqual(["sent"]);
});
test("preserva pausa manual e não chama a IA nem envia mensagens", async () => {
  manual = true;
  await processarEventosDirect(entradas());
  expect(historico).toEqual([]);
  expect(enviados).toEqual([]);
  expect(statuses).toEqual([]);
});
test("registra falha da IA sem persistir mensagem sensível do provedor", async () => {
  falhaIa = true;
  await processarEventosDirect(entradas());
  expect(statuses).toEqual(["failed_ai"]);
  expect(enviados).toEqual([]);
});
test("registra motivo fechado quando a Meta recusa o envio", async () => {
  falhaMeta = true;
  await processarEventosDirect(entradas());
  expect(statuses).toEqual(["failed_permission"]);
});
test("registra resposta acima do limite da API sem enviar", async () => {
  resposta = "a".repeat(1001);
  await processarEventosDirect(entradas());
  expect(statuses).toEqual(["failed_length"]);
  expect(enviados).toEqual([]);
});
test("transferência para atendente fica registrada para o aviso do painel", async () => {
  resposta = "[[REDIRECIONAR: quer falar com uma pessoa]]";
  await processarEventosDirect(entradas());
  expect(enviados).toEqual([{ recipient: { id: "client" }, messaging_type: "RESPONSE", message: { text: "Vou te transferir para um atendente, só um momento." } }]);
  expect(statuses).toEqual(["transferred"]);
  expect(avisos).toHaveLength(1);
  expect(avisos[0]).toMatchObject({ canal: "Messenger", contaId: "ig", contatoId: "client", agentId: "agent", motivo: "quer falar com uma pessoa" });
});

test("reenvio duplicado não gera nem envia outra resposta", async () => { duplicado = true; await processarEventosDirect(entradas()); expect(historico).toEqual([]); expect(enviados).toEqual([]); });

test("conclusão registra atendimento finalizado sem pausar a próxima mensagem", async () => { resposta = "Obrigado pelo contato! [[CONCLUIDO]]"; await processarEventosDirect(entradas()); expect(statuses).toEqual(["concluded"]); expect(enviados[0]?.message.text).toBe("Obrigado pelo contato!"); });
test("conversa em andamento não é tratada como atendimento novo", async () => {
  await processarEventosDirect(entradas());
  expect(jaCumprimentou).toBe(false);
  const saida = (ms) => ({ id: "ia", from: { id: "page" }, message: "Olá! Como posso ajudar?", created_time: new Date(Date.now() - ms).toISOString() });
  anterior = saida(30_000);
  await processarEventosDirect(entradas());
  expect(jaCumprimentou).toBe(true);
  expect(historico.map((m) => m.direcao)).toEqual(["entrada", "saida", "entrada"]);
});
