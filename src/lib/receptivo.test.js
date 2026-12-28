// Recepcionista com o agente de IA: a regra de entrada do LiveKit leva o que está no agente.
import { afterAll, beforeEach, expect, mock, test } from "bun:test";

const AG = "cccccccc-0000-4000-8000-000000000003";
let tabelas, livekit, regra, semColuna, falhaRegra;
const fetchReal = globalThis.fetch;
const db = { from: (t) => {
  const filtros = []; let acao = "ler", valor, um = false, cols = "*";
  const f = (fn) => { filtros.push(fn); return q; };
  const q = {
    select: (c) => { cols = c ?? "*"; return q; }, order: () => q, limit: () => q, eq: (c, v) => { if (c === "id_assistente" && semColuna) cols = "id_assistente"; return f((l) => l[c] === v); },
    neq: (c, v) => f((l) => l[c] !== v), in: (c, v) => f((l) => v.includes(l[c])),
    upsert: (v) => { acao = "gravar"; valor = v; return q; }, delete: () => { acao = "apagar"; return q; }, update: (v) => { acao = "mudar"; valor = v; return q; },
    maybeSingle: () => { um = true; return q; },
    then: (ok, ruim) => Promise.resolve().then(() => {
      if (semColuna && t === "atendentes_ia" && (cols.includes("id_assistente") || (valor && "id_assistente" in valor))) return { data: null, error: { message: "column id_assistente does not exist" } };
      const linhas = (tabelas[t] ??= []);
      if (acao === "gravar") { const a = linhas.find((l) => l.user_id === valor.user_id && l.sip_trunk_id === valor.sip_trunk_id); if (a) Object.assign(a, valor); else linhas.push({ prompt: "", voz_id: null, ...valor }); return { data: null, error: null }; }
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
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/integrations/supabase/admin.server", () => ({ supabaseAdmin: db }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: db }));
const { salvarAtendenteIa, listarAtendentesIa } = await import("./atendente-ia.functions");
const { saveWhatsappAiAgent, deleteWhatsappAiAgent } = await import("./whatsapp-ai.functions");

const agente = { id: AG, user_id: "eu", name: "Luna", language: "es", knowledge: "Limpeza custa R$ 180.", assuntos: [], quando_redirecionar: "", voz: { voz_id: "google/gemini-live-1:Kore", velocidade: "devagar", jeito: "formal" } };
beforeEach(() => {
  Object.assign(process.env, { LIVEKIT_URL: "wss://x.test", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s".repeat(32) });
  livekit = []; semColuna = false; falhaRegra = false; regra = { sip_dispatch_rule_id: "R", trunk_ids: ["IN"], name: "antiga" };
  tabelas = { whatsapp_ai_agents: [structuredClone(agente)], atendentes_ia: [], configuracoes_sip: [{ id: "l", user_id: "eu", nome_identificacao: "Recepção", telefone_associado: "+5511911110000", livekit_trunk_id: "ST_meu" }] };
  globalThis.fetch = async (url, o) => {
    const metodo = String(url).split("/").pop(), corpo = JSON.parse(o.body ?? "{}");
    if (metodo === "ListSIPInboundTrunk") return Response.json({ items: [{ sip_trunk_id: "IN", numbers: ["+5511911110000"] }] });
    if (metodo === "ListSIPDispatchRule") return Response.json({ items: regra ? [regra] : [] });
    livekit.push(metodo);
    if (metodo === "DeleteSIPDispatchRule") regra = null;
    if (metodo === "CreateSIPDispatchRule") { if (falhaRegra && corpo.metadata?.includes("R$ 200")) return new Response("erro", { status: 500 }); regra = { ...corpo, sip_dispatch_rule_id: "N" }; }
    return Response.json({});
  };
});
afterAll(() => { globalThis.fetch = fetchReal; });
const config = () => JSON.parse(regra.metadata);
const salvar = (o = {}) => salvarAtendenteIa({ data: { sip_trunk_id: "ST_meu", usar_ia: true, saudacao: "Hola", id_assistente: AG, numeros_transferencia: {}, numero_transferencia_padrao: "", ...o } });
const salvarAgente = (o = {}) => saveWhatsappAiAgent({ data: { id: AG, name: "Luna", area: "Suporte", tone: "acolhedor", emojiUsage: "raramente", responseLength: "medias", language: "es", knowledge: "Limpeza custa R$ 200.", ...o } });

test("a linha atende com o prompt, a voz, o idioma e o nome do agente", async () => {
  expect((await salvar()).ok).toBe(true);
  expect(config()).toMatchObject({ prompt: "Limpeza custa R$ 180.", saudacao: "Hola", agente: "Luna", idioma: "es", voz_id: "google/gemini-live-1:Kore", velocidade: "devagar", jeito: "formal" });
  expect((await listarAtendentesIa()).itens[0]).toMatchObject({ id_assistente: AG, saudacao: "Hola", tem_texto_antigo: false });
});
test("mudou o agente, a linha muda junto; se nada mudou, a regra não é mexida", async () => {
  await salvar(); await salvarAgente();
  expect(config()).toMatchObject({ prompt: "Limpeza custa R$ 200.", saudacao: "Hola" });
  livekit = []; await salvarAgente();
  expect(livekit).toEqual([]);
});
test("agente de outra conta ou apagado não entra na linha", async () => {
  tabelas.whatsapp_ai_agents[0].user_id = "outro";
  expect((await salvar()).ok).toBe(false);
  expect([livekit, tabelas.atendentes_ia]).toEqual([[], []]);
});
test("linha antiga segue com o texto e a voz dela até escolher um agente", async () => {
  tabelas.atendentes_ia = [{ user_id: "eu", sip_trunk_id: "ST_meu", telefone: "+5511911110000", usar_ia: true, prompt: "Texto antigo", saudacao: "Oi", voz_id: "google/gemini-live-1:Puck", numeros_transferencia: {} }];
  expect((await listarAtendentesIa()).itens[0]).toMatchObject({ id_assistente: "", tem_texto_antigo: true });
  expect((await salvar({ id_assistente: "", saudacao: "Olá" })).ok).toBe(true);
  expect(config()).toMatchObject({ prompt: "Texto antigo", saudacao: "Olá", voz_id: "google/gemini-live-1:Puck" });
  await salvar(); expect(config().prompt).toBe("Limpeza custa R$ 180.");
  expect(tabelas.atendentes_ia[0].prompt).toBe("Texto antigo");
});
test("linha nova com IA pede um agente; sem IA, não", async () => {
  expect((await salvar({ id_assistente: "" })).erro).toContain("Escolha o agente");
  expect((await salvar({ id_assistente: "", usar_ia: false })).ok).toBe(true);
});
test("se a linha não atualizar, avisa que o agente foi salvo e o telefone continua atendendo", async () => {
  await salvar(); falhaRegra = true;
  await expect(salvarAgente()).rejects.toThrow("O agente foi salvo, mas");
  expect(tabelas.whatsapp_ai_agents[0].knowledge).toBe("Limpeza custa R$ 200.");
  expect(config().prompt).toBe("Limpeza custa R$ 180.");
});
test("número que saiu da conta não é alterado pelo agente", async () => {
  await salvar(); livekit = [];
  tabelas.configuracoes_sip = [{ user_id: "outro", telefone_associado: "+5511911110000", livekit_trunk_id: "ST_outro" }];
  await salvarAgente();
  expect(livekit).toEqual([]);
});
test("agente que atende um número não é excluído", async () => {
  await salvar();
  await expect(deleteWhatsappAiAgent({ data: { id: AG } })).rejects.toThrow("+5511911110000");
  await salvar({ id_assistente: "", usar_ia: false });
  await deleteWhatsappAiAgent({ data: { id: AG } });
  expect(tabelas.whatsapp_ai_agents).toEqual([]);
});
test("antes do SQL novo: agente salva e exclui normalmente, e escolher um na linha pede o SQL", async () => {
  semColuna = true;
  expect((await salvar()).erro).toContain("20261229_recepcionista_agente.sql");
  expect((await salvar({ id_assistente: "", usar_ia: false })).ok).toBe(true);
  await salvarAgente(); await deleteWhatsappAiAgent({ data: { id: AG } });
  expect(tabelas.whatsapp_ai_agents).toEqual([]);
});
