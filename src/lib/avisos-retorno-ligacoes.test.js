import { afterAll, beforeEach, expect, mock, setSystemTime, test } from "bun:test";

// Banco em memória com os filtros usados por estes fluxos.
let tabelas, erroDe, emails, meta, statusMeta, livekit, falhaRegra, liberada;
const fetchReal = globalThis.fetch;
const passaOr = (l, f) => f.split(",").some((p) => {
  const [, col, op, v] = p.match(/^(\w+)\.(is|lt)\.(.+)$/);
  return op === "is" ? l[col] == null : l[col] != null && l[col] < v.replace(/"/g, "");
});
const db = { from: (t) => {
  const filtros = []; let acao = "ler", valor, um = false;
  const f = (fn) => { filtros.push(fn); return q; };
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c, v) => f((l) => l[c] === v), neq: (c, v) => f((l) => l[c] !== v), in: (c, v) => f((l) => v.includes(l[c])),
    is: (c) => f((l) => l[c] == null), gt: (c, v) => f((l) => l[c] > v), gte: (c, v) => f((l) => l[c] >= v), or: (s) => f((l) => passaOr(l, s)),
    match: (o) => f((l) => Object.entries(o).every(([c, v]) => l[c] === v)),
    update: (v) => { acao = "mudar"; valor = v; return q; }, insert: (v) => { acao = "criar"; valor = v; return q; },
    upsert: (v) => { acao = "criar"; valor = v; return q; }, delete: () => { acao = "apagar"; return q; },
    maybeSingle: () => { um = true; return q; },
    then: (ok, ruim) => Promise.resolve().then(() => {
      if (erroDe === t) return { data: null, error: { message: "fora do ar" } };
      const linhas = (tabelas[t] ??= []);
      // Mesma trava do banco real: uma linha de controle por conversa.
      if (acao === "criar" && t === "whatsapp_ai_conversation_controls" && linhas.some((l) => l.conversation_id === valor.conversation_id)) return { data: null, error: { code: "23505" } };
      if (acao === "criar") { linhas.push({ ...valor }); return { data: null, error: null }; }
      const achadas = linhas.filter((l) => filtros.every((x) => x(l)));
      if (acao === "mudar") achadas.forEach((l) => Object.assign(l, valor));
      if (acao === "apagar") tabelas[t] = linhas.filter((l) => !achadas.includes(l));
      const copia = structuredClone(achadas);
      return { data: um ? (copia[0] ?? null) : copia, error: null };
    }).then(ok, ruim),
  };
  return q;
} };

mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validar = (d) => d;
  const c = { middleware: () => c, inputValidator: (v) => { validar = v; return c; }, handler: (h) => (a) => h({ data: validar(a?.data), context: { userId: "eu" } }) };
  return c;
} }));
mock.module("@tanstack/react-start/server", () => ({ getRequest: () => ({ headers: new Headers({ authorization: "Bearer teste" }) }) }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/integrations/supabase/admin.server", () => ({ supabaseAdmin: db }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: db }));
mock.module("@/lib/acesso.server", () => ({ automacaoLiberada: async () => liberada }));
mock.module("@/lib/whatsapp-ai.server", () => ({ decryptApiKey: async () => "chave" }));
mock.module("./email-templates/send-email", () => ({ sendTemplateEmail: async (modelo, para, o) => { emails.push({ modelo, para, ...o }); return { sent: true }; } }));

const { notificarAtendimento, notificarTransferenciaDirect } = await import("./notificacoes-atendimento.server");
const { processarRetornos } = await import("./whatsapp-retorno.server");
const { salvarAtendenteIa } = await import("./atendente-ia.functions");
const { criarLinhaSip } = await import("./ligacao.functions");

const agente = { id: "ag", user_id: "eu", name: "Ana", capture_fields: [], notificar_whatsapp: true, notificar_whatsapp_numeros: ["5511900000001"], notificar_email: false, notificar_emails: [], retorno_ausencia: true, retorno_horas: [1, 2, 3] };
beforeEach(() => {
  Object.assign(process.env, { LIVEKIT_URL: "wss://x.test", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s".repeat(32), LIGACAO_API_URL: "https://voz.test" });
  setSystemTime(new Date("2026-12-22T09:01:00-03:00"));
  erroDe = null; emails = []; meta = []; statusMeta = 200; livekit = []; falhaRegra = false; liberada = true;
  tabelas = {
    whatsapp_ai_agents: [{ ...agente }], whatsapp_ai_conversation_controls: [{ user_id: "eu", conversation_id: "c1" }],
    whatsapp_conversas: [{ id: "c1", user_id: "eu", phone_number_id: "p1", contato_wa_id: "5511988887777", contato_nome: "Maria", ultima_em: "2026-12-21T22:00:00.000Z", dados_capturados: {} }],
    whatsapp_mensagens: [
      { conversa_id: "c1", direcao: "saida", texto: "Quer agendar?", criado_em: "2026-12-21T22:00:00.000Z" },
      { conversa_id: "c1", direcao: "entrada", texto: "Oi", criado_em: "2026-12-21T21:59:00.000Z" },
    ],
    whatsapp_numeros: [{ user_id: "eu", phone_number_id: "p1", waba_id: "w1", whatsapp_ai_agent_id: "ag" }],
    whatsapp_accounts: [{ user_id: "eu", waba_id: "w1", access_token: "t" }],
    whatsapp_ai_credentials: [{ user_id: "eu", gemini_api_key_ciphertext: "x" }],
    configuracoes_sip: [{ user_id: "outro", telefone_associado: "+5511999990000", livekit_trunk_id: "ST_outro" }, { user_id: "eu", telefone_associado: "+5511911110000", livekit_trunk_id: "ST_meu" }],
  };
  globalThis.fetch = async (url, o) => {
    const u = String(url);
    if (u.includes("generativelanguage")) return Response.json({ candidates: [{ content: { parts: [{ text: "Ainda quer agendar? [[CONCLUIDO]]" }] } }] });
    if (u.includes("graph.facebook.com")) { meta.push(JSON.parse(o.body)); return Response.json({ messages: [{ id: "m" }] }, { status: statusMeta }); }
    const metodo = u.split("/").pop(); const corpo = JSON.parse(o.body ?? "{}"); livekit.push([metodo, corpo]);
    if (metodo === "ListSIPInboundTrunk") return Response.json({ items: [{ sip_trunk_id: "IN", numbers: ["+5511911110000", "+5511999990000"] }] });
    if (metodo === "ListSIPDispatchRule") return Response.json({ items: [{ sip_dispatch_rule_id: "R", trunk_ids: ["IN"], name: "antiga" }] });
    if (metodo === "CreateSIPDispatchRule" && falhaRegra && corpo.name !== "antiga") return new Response("erro", { status: 500 });
    return Response.json({});
  };
});
afterAll(() => { globalThis.fetch = fetchReal; setSystemTime(); });

const avisar = (mais = {}) => notificarAtendimento(db, { tipo: "transbordo", userId: "eu", agentId: "ag", conversationId: "c1", contactWaId: "5511988887777", phoneNumberId: "p1", accessToken: "t", apiKey: "k", historico: [], motivo: "Quer uma pessoa", ...mais });

test("a mesma transferência avisa uma vez; outra, depois, avisa de novo", async () => {
  await avisar(); await avisar();
  expect(meta).toHaveLength(1);
  setSystemTime(new Date("2026-12-22T09:12:00-03:00"));
  await avisar();
  expect(meta).toHaveLength(2);
});
test("conclusão repete só depois de 12h", async () => {
  const fim = { tipo: "completo", concluido: true };
  await avisar(fim);
  setSystemTime(new Date("2026-12-22T20:00:00-03:00")); await avisar(fim);
  expect(meta).toHaveLength(1);
  setSystemTime(new Date("2026-12-22T21:02:00-03:00")); await avisar(fim);
  expect(meta).toHaveLength(2);
});
test("aviso recusado pela Meta não conta como avisado", async () => {
  statusMeta = 400; await avisar();
  expect(tabelas.whatsapp_ai_conversation_controls[0].notificado_transbordo_em).toBeNull();
  statusMeta = 200; await avisar();
  expect(meta).toHaveLength(2);
});
test("o aviso por e-mail é enviado para cada endereço", async () => {
  Object.assign(tabelas.whatsapp_ai_agents[0], { notificar_whatsapp: false, notificar_email: true, notificar_emails: ["a@x.com", "b@x.com"] });
  await avisar(); await avisar();
  expect(emails.map((e) => e.para)).toEqual(["a@x.com", "b@x.com"]);
  expect(emails[0]).toMatchObject({ modelo: "aviso-atendimento", templateData: { cliente: "Maria", contato: "+5511988887777" } });
  expect(meta).toHaveLength(0);
});
test("com WhatsApp e e-mail desmarcados, nada sai, mesmo com destinos salvos", async () => {
  Object.assign(tabelas.whatsapp_ai_agents[0], { notificar_whatsapp: false, notificar_email: false, notificar_emails: ["a@x.com"] });
  await avisar(); await avisar({ tipo: "completo", concluido: true });
  for (const canal of ["Messenger", "Instagram"]) await notificarTransferenciaDirect(db, { canal, userId: "eu", contaId: "f", contatoId: "p", mensagemId: "m", agentId: "ag", apiKey: "", historico: [], motivo: "x" });
  expect(meta).toHaveLength(0); expect(emails).toHaveLength(0);
});
test("só o canal marcado recebe", async () => {
  Object.assign(tabelas.whatsapp_ai_agents[0], { notificar_email: false, notificar_emails: ["a@x.com"] });
  await avisar();
  expect(meta).toHaveLength(1); expect(emails).toHaveLength(0);
});
test("transferência no Messenger avisa a equipe", async () => {
  tabelas.facebook_contact_profiles = [{ user_id: "eu", fb_id: "f", psid: "p", dados: { name: "João" } }];
  await notificarTransferenciaDirect(db, { canal: "Messenger", userId: "eu", contaId: "f", contatoId: "p", mensagemId: "m", agentId: "ag", apiKey: "", historico: [], motivo: "Quer uma pessoa" });
  expect(meta[0].template.components[0].parameters.map((p) => p.text).slice(0, 2)).toEqual(["João", "Messenger"]);
});

test("retornos da noite viram uma mensagem só às 9h, sem marcador interno", async () => {
  await processarRetornos();
  setSystemTime(new Date("2026-12-22T09:03:00-03:00")); await processarRetornos();
  expect(meta.map((m) => m.text.body)).toEqual(["Ainda quer agendar?"]);
  expect(tabelas.whatsapp_retornos.map((r) => [r.horas, r.status])).toEqual([[3, "enviado"]]);
});
test("retorno atrasado não sai depois das 18h: espera as 9h", async () => {
  tabelas.whatsapp_mensagens = [
    { conversa_id: "c1", direcao: "saida", texto: "Quer agendar?", criado_em: "2026-12-22T17:00:00.000Z" },
    { conversa_id: "c1", direcao: "entrada", texto: "Oi", criado_em: "2026-12-22T16:59:00.000Z" },
  ];
  tabelas.whatsapp_conversas[0].ultima_em = "2026-12-22T17:00:00.000Z";
  for (const h of ["2026-12-22T18:00:00", "2026-12-22T20:30:00", "2026-12-23T08:59:00"]) { setSystemTime(new Date(`${h}-03:00`)); await processarRetornos(); }
  expect(meta).toHaveLength(0);
  setSystemTime(new Date("2026-12-23T09:00:00-03:00")); await processarRetornos();
  expect(meta).toHaveLength(1);
});
test("se der 18h enquanto a IA escreve, não envia", async () => {
  const antes = globalThis.fetch;
  setSystemTime(new Date("2026-12-22T17:59:58-03:00"));
  globalThis.fetch = async (u, o) => { if (String(u).includes("generativelanguage")) setSystemTime(new Date("2026-12-22T18:00:01-03:00")); return antes(u, o); };
  await processarRetornos();
  expect(meta).toHaveLength(0);
  expect(tabelas.whatsapp_retornos).toEqual([]);
});
test("conta sem assinatura não envia retorno", async () => {
  liberada = false; await processarRetornos();
  expect(meta).toHaveLength(0);
});

const salvar = (tronco, telefone) => salvarAtendenteIa({ data: { sip_trunk_id: tronco, telefone, usar_ia: true, prompt: "p", saudacao: "s", numeros_transferencia: {}, numero_transferencia_padrao: "" } });
test("não altera o atendimento do número de outra conta", async () => {
  expect(await salvar("ST_outro", "+5511999990000")).toEqual({ ok: false, erro: "Esta linha não foi encontrada na sua conta." });
  tabelas.configuracoes_sip.push({ user_id: "eu", telefone_associado: "+5511999990000", livekit_trunk_id: "ST_copia" });
  expect((await salvar("ST_copia", "+5511999990000")).ok).toBe(false);
  erroDe = "configuracoes_sip";
  expect((await salvar("ST_meu", "+5511911110000")).ok).toBe(false);
  expect(livekit).toEqual([]);
});
test("usa o número da linha cadastrada, não o informado pelo navegador", async () => {
  expect((await salvar("ST_meu", "+5511999990000")).ok).toBe(true);
  expect(livekit.at(-1)[1].name).toBe("atendente-+5511911110000");
});
test("se a nova regra falhar, a antiga volta", async () => {
  falhaRegra = true;
  expect((await salvar("ST_meu")).ok).toBe(false);
  expect(livekit.at(-1)).toEqual(["CreateSIPDispatchRule", { trunk_ids: ["IN"], name: "antiga" }]);
});
test("não cadastra linha com número de outra conta", async () => {
  const r = await criarLinhaSip({ data: { nome_identificacao: "x", telefone_associado: "+5511999990000", sip_host: "h", sip_usuario: "u", sip_senha: "s" } });
  expect(r).toEqual({ ok: false, erro: "Este número já está cadastrado em outra conta." });
  expect(livekit).toEqual([]);
});
