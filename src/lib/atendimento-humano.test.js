import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { createHmac } from "node:crypto";

// Webhook real, com avisos assinados, banco em memória e nenhuma chamada externa.
let tabelas, semColuna;
const CHAVES = { whatsapp_ai_conversation_controls: ["user_id", "conversation_id"], whatsapp_conversas: ["phone_number_id", "contato_wa_id"] };
const UNICAS = { whatsapp_mensagens: "wa_message_id", whatsapp_ai_runs: "inbound_message_id" };
let seq = 0;
const chatDb = { from: (nome) => {
  const linhas = (tabelas[nome] ??= []);
  const filtros = [];
  let acao = "select", valor, ordem, limite, campos = "";
  const filtro = (fn) => { filtros.push(fn); return q; };
  const executar = () => {
    if (semColuna && campos.includes("mensagem_finalizacao")) return { data: null, error: { code: "42703", message: "column mensagem_finalizacao does not exist" } };
    if (acao === "insert") {
      const u = UNICAS[nome];
      if (u && valor[u] && linhas.some((l) => l[u] === valor[u])) return { data: null, error: { code: "23505", message: "dup" } };
      const nova = { id: `${nome}-${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...valor };
      linhas.push(nova);
      return { data: [nova], error: null };
    }
    if (acao === "upsert") {
      const atual = linhas.find((l) => CHAVES[nome].every((c) => l[c] === valor[c]));
      if (atual) Object.assign(atual, { updated_at: new Date().toISOString() }, valor); else linhas.push({ id: `${nome}-${++seq}`, updated_at: new Date().toISOString(), ...valor });
      return { data: [atual ?? linhas.at(-1)], error: null };
    }
    let r = linhas.filter((l) => filtros.every((f) => f(l)));
    if (acao === "update") r.forEach((l) => Object.assign(l, { updated_at: new Date().toISOString() }, valor));
    if (acao === "delete") tabelas[nome] = linhas.filter((l) => !r.includes(l));
    if (ordem) r = [...r].sort((a, b) => (Date.parse(a[ordem.c]) - Date.parse(b[ordem.c])) * (ordem.asc ? 1 : -1));
    return { data: limite ? r.slice(0, limite) : r, error: null };
  };
  const um = async () => { const r = executar(); return { ...r, data: r.data?.[0] ? { ...r.data[0] } : null }; };
  const t = (v) => (Number.isNaN(Date.parse(v)) ? v : Date.parse(v));
  const q = {
    select: (c = "") => { campos = c; return q; }, order: (c, o) => { ordem = { c, asc: o?.ascending !== false }; return q; }, limit: (n) => { limite = n; return q; },
    insert: (v) => { acao = "insert"; valor = v; return q; }, upsert: (v) => { acao = "upsert"; valor = v; return q; },
    update: (v) => { acao = "update"; valor = v; return q; }, delete: () => { acao = "delete"; return q; },
    eq: (c, v) => filtro((l) => l[c] === v), neq: (c, v) => filtro((l) => l[c] !== v), match: (o) => filtro((l) => Object.entries(o).every(([c, v]) => l[c] === v)),
    gt: (c, v) => filtro((l) => t(l[c]) > t(v)), lt: (c, v) => filtro((l) => t(l[c]) < t(v)), gte: (c, v) => filtro((l) => t(l[c]) >= t(v)), lte: (c, v) => filtro((l) => t(l[c]) <= t(v)),
    in: (c, v) => filtro((l) => v.includes(l[c])), contains: () => filtro(() => false), is: (c, v) => filtro((l) => (l[c] ?? null) === v),
    maybeSingle: um, single: um, then: (ok, erro) => Promise.resolve().then(executar).then(ok, erro),
  };
  return q;
} };
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb }));
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validar = (d) => d;
  const c = { middleware: () => c, inputValidator: (f) => { validar = f; return c; }, handler: (f) => (a = {}) => f({ data: validar(a.data), context: { userId: "dono" } }) };
  return c;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/assinatura-mensagem.server", () => ({ assinaturaDoRemetente: async () => "Ana" }));

const H = 3_600_000;
const FINAL = "Atendimento finalizado! Obrigado pelo contato com a gente.";
const original = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, env: { ...process.env } };
let enviadas, POST, enviarPainel, chave;

beforeAll(async () => {
  process.env.META_APP_SECRET = "segredo-teste"; process.env.DISPAROS_CRON_SECRET = "cron-teste"; process.env.WHATSAPP_AI_ENCRYPTION_KEY = "chave-teste";
  delete process.env.STRIPE_SECRET_KEY;
  globalThis.setTimeout = (f, _ms, ...a) => original.setTimeout(f, 0, ...a);
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("generativelanguage")) return Response.json({ candidates: [{ content: { parts: [{ text: "Resposta da IA" }] }, finishReason: "STOP" }] });
    if (!String(url).startsWith("https://graph.facebook.com/")) throw new Error(`Chamada externa inesperada: ${url}`);
    const corpo = JSON.parse(init.body);
    if (corpo.type === "text") enviadas.push(corpo.text.body);
    return Response.json({ messages: [{ id: `api-${++seq}` }] });
  };
  const ia = await import("./whatsapp-ai.server");
  chave = await ia.encryptApiKey("chave-falsa");
  POST = (await import("../routes/api/public/webhooks/whatsapp")).Route.options.server.handlers.POST;
  enviarPainel = (await import("./whatsapp.functions")).enviarMensagemWhatsapp;
});
afterAll(() => { globalThis.fetch = original.fetch; globalThis.setTimeout = original.setTimeout; process.env = original.env; });

beforeEach(() => {
  enviadas = []; semColuna = false;
  tabelas = {
    assinaturas: [{ user_id: "dono", status: "active", environment: "sandbox", current_period_end: null, stripe_subscription_id: "cortesia_dono" }, { user_id: "dono", status: "active", environment: "live", current_period_end: null, stripe_subscription_id: "cortesia_dono" }],
    whatsapp_numeros: [{ phone_number_id: "num", user_id: "dono", waba_id: "conta", whatsapp_ai_agent_id: "ag" }],
    whatsapp_accounts: [{ user_id: "dono", waba_id: "conta", access_token: "token-falso" }],
    whatsapp_ai_credentials: [{ user_id: "dono", gemini_api_key_ciphertext: chave }],
    whatsapp_ai_agents: [{ id: "ag", user_id: "dono", name: "Bia", area: "Vendas", tone: "acolhedor", emoji_usage: "nunca", language: "pt-BR", response_length: "curtas", mission: "", restrictions: "", knowledge: "Atenda.", auto_atender: true, mensagem_finalizacao: FINAL }],
    whatsapp_conversas: [{ id: "conv", user_id: "dono", phone_number_id: "num", contato_wa_id: "5511", ultima_em: ha(20), nao_lidas: 0, dados_capturados: { nome: "x" } }],
    whatsapp_mensagens: [], whatsapp_ai_runs: [],
    whatsapp_ai_conversation_controls: [{ user_id: "dono", conversation_id: "conv", manual_takeover: false, updated_at: ha(48) }],
  };
});

const ha = (h) => new Date(Date.now() - h * H).toISOString();
const ts = (h) => String(Math.floor((Date.now() - h * H) / 1000));
const webhook = async (field, value) => {
  const body = JSON.stringify({ entry: [{ changes: [{ field, value: { metadata: { phone_number_id: "num" }, ...value } }] }] });
  const r = await POST({ request: new Request("https://x.test/api", { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", "segredo-teste").update(body).digest("hex")}` } }) });
  expect(r.status).toBe(200);
};
const celular = (body, h = 0) => webhook("smb_message_echoes", { message_echoes: [{ id: `eco-${++seq}`, to: "5511", type: "text", timestamp: ts(h), text: { body } }] });
const cliente = (body, h = 0) => webhook("messages", { messages: [{ id: `cli-${++seq}`, from: "5511", type: "text", timestamp: ts(h), text: { body } }] });
const painel = (texto) => enviarPainel({ data: { conversaId: "conv", texto } });
const rodada = () => POST({ request: new Request("https://x.test/api?recuperar=1", { method: "POST", headers: { "x-cron-secret": "cron-teste" } }) }).then((r) => r.json());
const antiga = (direcao, h, texto = "oi") => tabelas.whatsapp_mensagens.push({ id: `m-${++seq}`, conversa_id: "conv", user_id: "dono", wa_message_id: `ant-${seq}`, direcao, tipo: "text", texto, criado_em: ha(h) });
const controle = () => tabelas.whatsapp_ai_conversation_controls[0];
const pausar = () => Object.assign(controle(), { manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular", updated_at: ha(48) });

describe("equipe e IA na mesma conversa", () => {
  test("sem a equipe, a IA responde (controle do teste)", async () => {
    await cliente("Olá");
    expect(enviadas).toEqual(["Resposta da IA"]);
  });

  for (const [origem, responder] of [["celular", celular], ["painel", painel]]) {
    test(`resposta pelo ${origem} pausa a IA`, async () => {
      antiga("entrada", 0.1);
      await responder("Oi, aqui é a Ana");
      expect(controle()).toMatchObject({ manual_takeover: true, redirecionado_motivo: "celular" });
      enviadas = [];
      await cliente("Tudo bem?");
      expect(enviadas).toEqual([]);
    });

    test(`mensagem de finalização pelo ${origem} devolve a conversa à IA`, async () => {
      antiga("saida", 0.2); pausar();
      await responder(FINAL);
      expect(controle()).toMatchObject({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
      expect(tabelas.whatsapp_conversas[0]).toMatchObject({ status_atendimento: "encerrado", dados_capturados: {} });
      enviadas = [];
      await cliente("Mais uma dúvida");
      expect(enviadas).toEqual(["Resposta da IA"]);
    });
  }

  test("finalização reativa também conversa pausada no painel ou transferida", async () => {
    for (const c of [{ redirecionado_em: null, redirecionado_motivo: null }, { redirecionado_em: ha(1), redirecionado_motivo: "Cliente pediu atendente" }]) {
      Object.assign(controle(), { manual_takeover: true, ...c });
      await celular(FINAL);
      expect(controle().manual_takeover).toBe(false);
      tabelas.whatsapp_mensagens = [];
    }
  });

  test("assistente com início manual continua desligado depois da finalização", async () => {
    tabelas.whatsapp_ai_agents[0].auto_atender = false; pausar();
    await celular(FINAL);
    expect(controle()).toMatchObject({ manual_takeover: true, redirecionado_motivo: null });
  });

  test("equipe volta a escrever depois de finalizar: pausa de novo", async () => {
    await celular(FINAL, 0.1);
    await celular("Esqueci de avisar uma coisa");
    expect(controle().manual_takeover).toBe(true);
  });

  test("aviso atrasado do celular não desfaz a finalização nem a pausa mais recente", async () => {
    await celular(FINAL, 0.1);
    await celular("mensagem antiga", 0.5);
    expect(controle().manual_takeover).toBe(false);
    await celular("Nova mensagem", 0.05);
    await celular(FINAL, 0.4);
    expect(controle().manual_takeover).toBe(true);
  });

  test("cliente citando o texto de finalização não reativa a IA", async () => {
    antiga("saida", 1); pausar();
    await cliente(FINAL);
    expect(controle().manual_takeover).toBe(true);
    expect(enviadas).toEqual([]);
  });

  test("menos de 12h de silêncio: IA quieta; 12h ou mais: volta, mesmo com mensagens seguidas", async () => {
    antiga("saida", 11.5); pausar();
    await cliente("Oi");
    expect(enviadas).toEqual([]);
    tabelas.whatsapp_mensagens = []; antiga("saida", 13);
    antiga("entrada", 0.001, "Oi");
    await cliente("Alguém aí?");
    expect(enviadas).toEqual(["Resposta da IA"]);
    expect(controle().manual_takeover).toBe(false);
  });

  for (const [nome, c] of [
    ["botão", { redirecionado_em: null, redirecionado_motivo: null }],
    ["transferência", { redirecionado_em: ha(11), redirecionado_motivo: "Cliente pediu atendente" }],
    ["conclusão pela IA", { redirecionado_em: ha(11), redirecionado_motivo: "Atendimento concluído (lead qualificado)" }],
  ]) {
    test(`pausa por ${nome}: mesma regra de 12h`, async () => {
      antiga("saida", 11);
      Object.assign(controle(), { manual_takeover: true, updated_at: ha(11), ...c });
      await cliente("Oi");
      expect(enviadas).toEqual([]);
      tabelas.whatsapp_mensagens = []; antiga("saida", 12.5);
      controle().updated_at = ha(12.5);
      await cliente("Oi de novo");
      expect(enviadas).toEqual(["Resposta da IA"]);
      expect(controle()).toMatchObject({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
    });
  }

  test("IA desligada agora numa conversa parada há dias continua desligada", async () => {
    antiga("saida", 60);
    Object.assign(controle(), { manual_takeover: true, updated_at: ha(0.1) });
    await cliente("Oi");
    await cliente("Tem alguém?");
    expect(enviadas).toEqual([]);
  });

  test("cliente pede atendente: a IA avisa, para na hora e a conversa entra na lista de espera", async () => {
    await cliente("Quero falar com um atendente");
    expect(enviadas).toEqual(["Vou te transferir para um atendente, só um momento."]);
    expect(controle().manual_takeover).toBe(true);
    expect(controle().redirecionado_em).toBeTruthy();
    await cliente("Ainda está aí?");
    expect(enviadas).toHaveLength(1);
  });

  test("assistente com início manual não volta sozinho e mantém o aviso de espera", async () => {
    tabelas.whatsapp_ai_agents[0].auto_atender = false;
    antiga("saida", 30);
    Object.assign(controle(), { manual_takeover: true, updated_at: ha(30), redirecionado_em: ha(30), redirecionado_motivo: "Cliente pediu atendente" });
    await cliente("Oi");
    expect(enviadas).toEqual([]);
    expect(controle().redirecionado_em).toBeTruthy();
  });

  test("verificação automática respeita as 12h desde a última mensagem do cliente", async () => {
    antiga("saida", 20); antiga("entrada", 10); pausar();
    tabelas.whatsapp_conversas[0].ultima_em = ha(10);
    await rodada();
    expect(enviadas).toEqual([]);
    tabelas.whatsapp_recuperacao_rodadas = [];
    tabelas.whatsapp_mensagens = []; antiga("saida", 20); antiga("entrada", 12.5);
    tabelas.whatsapp_conversas[0].ultima_em = ha(12.5);
    await rodada();
    expect(enviadas).toEqual(["Resposta da IA"]);
  });

  test("novo ciclo limpa a marca de transferência antiga", async () => {
    antiga("saida", 30);
    Object.assign(controle(), { manual_takeover: true, updated_at: ha(30), redirecionado_em: ha(30), redirecionado_motivo: "Cliente pediu atendente" });
    await cliente("Voltei");
    expect(controle()).toMatchObject({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
  });

  test("banco sem a coluna nova: pausa funciona e a mensagem padrão finaliza", async () => {
    semColuna = true;
    await celular("Oi, aqui é a Ana", 0.1);
    expect(controle().manual_takeover).toBe(true);
    await celular("✅ Atendimento encerrado.");
    expect(controle().manual_takeover).toBe(false);
  });
});
