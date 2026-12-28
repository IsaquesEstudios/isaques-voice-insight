// Plano de voz sobre um Postgres real em memória, com o SQL de docs/migrations e o LiveKit simulado.
// Precisa do pacote @electric-sql/pglite (fora do projeto): PGLITE=/caminho/pglite/dist/index.js bun test src/lib/voz.test.js
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SignJWT } from "jose";
import { classificarNumero, precoMinuto, REAL } from "./voz-tarifas";
import { documentoValido, formatarCampo, pedidoNumero } from "./voz-numero";

test("só fixo e celular do Brasil são aceitos", () => {
  expect(classificarNumero("+5511999998888")).toBe("celular");
  expect(classificarNumero("+551133334444")).toBe("fixo");
  for (const n of ["+14155550100", "+558001234567", "+55190", "+5511899998888", "+351912345678", "+5510999998888", ""]) expect(classificarNumero(n)).toBeNull();
});
test("preço muda após 20 horas; linha própria só paga depois", () => {
  const p = (tarifa, segundosMes, linhaPropria = false) => precoMinuto({ tarifa, segundosMes, linhaPropria }) / REAL;
  expect([p("celular", 0), p("fixo", 0), p("receber", 0)]).toEqual([0.2, 0.12, 0.1]);
  expect([p("celular", 71_999), p("celular", 72_000), p("fixo", 72_000), p("receber", 72_000)]).toEqual([0.2, 0.35, 0.3, 0.3]);
  expect([p("celular", 0, true), p("celular", 72_000, true)]).toEqual([0, 0.15]);
});
test("campos do pedido são formatados ao digitar, colar e apagar", () => {
  const f = (campo, valor, pessoa = "pf") => formatarCampo(campo, valor, pessoa);
  for (const t of ["5511988887777", "+55 11 98888-7777", "011988887777", "11988887777", "(11) 98888-7777"]) expect(f("telefone", t)).toBe("(11) 98888-7777");
  expect([f("telefone", "1133334444"), f("telefone", "551133334444"), f("telefone", "55999998888")]).toEqual(["(11) 3333-4444", "(11) 3333-4444", "(55) 99999-8888"]);
  expect([f("documento", "52998224725"), f("documento", "11222333000181", "pj"), f("cep", "01001000"), f("uf", "sp ")]).toEqual(["529.982.247-25", "11.222.333/0001-81", "01001-000", "SP"]);
  expect([f("documento", "529."), f("cep", "01001-"), f("telefone", "(11) "), f("telefone", ""), f("nome", "Ana 1")]).toEqual(["529", "01001", "(11", "", "Ana 1"]);
  // Digitando tecla por tecla e apagando até o fim.
  let v = ""; for (const c of "11988887777") v = f("telefone", v + c); expect(v).toBe("(11) 98888-7777");
  for (let i = 0; v && i < 30; i++) v = f("telefone", v.slice(0, -1)); expect(v).toBe("");
});
test("CPF, CNPJ e documentos do pedido são conferidos", () => {
  expect([documentoValido("529.982.247-25"), documentoValido("11.222.333/0001-81")]).toEqual([true, true]);
  expect([documentoValido("529.982.247-26"), documentoValido("111.111.111-11"), documentoValido("123")]).toEqual([false, false, false]);
  const doc = (tipo) => ({ tipo, mime: "image/png", base64: "A".repeat(200) });
  const base = { id: crypto.randomUUID(), numero: "+551133334444", pessoa: "pf", nome: "Pessoa Teste", documento: "529.982.247-25", telefone: "11999998888", cep: "01001-000", endereco: "Rua A", casa: "1", cidade: "São Paulo", uf: "sp", aceito: true, documentos: [doc("identidade"), doc("residencia")] };
  expect(pedidoNumero.safeParse(base).success).toBe(true);
  for (const telefone of ["5511999998888", "(11) 99999-8888", "+55 (11) 99999-8888"]) expect(pedidoNumero.parse({ ...base, telefone }).telefone).toBe("11999998888");
  for (const casa of ["12 apto 3", "S/N", "sn"]) expect(pedidoNumero.safeParse({ ...base, casa }).success).toBe(true);
  for (const ruim of [{ telefone: "999998888" }, { casa: "" }, { casa: "casa" }, { aceito: false }, { numero: "+5511999998888" }, { numero: "+14155550100" }, { documentos: [doc("identidade")] }, { pessoa: "pj" }, { documento: "11.222.333/0001-81" }, { documentos: [{ ...doc("identidade"), mime: "text/html" }, doc("residencia")] }]) expect(pedidoNumero.safeParse({ ...base, ...ruim }).success).toBe(false);
});

const pg = await import(process.env.PGLITE || "@electric-sql/pglite").catch(() => null);
const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002";
const LA = "11111111-0000-4000-8000-000000000001", LB = "22222222-0000-4000-8000-000000000002";
let db, salas, removidas, falhaLivekit;
let criadas = [], discadas = [], desligadas = [], falhaDiscar = false, atendente = true;
const chatDb = {
  rpc: async (f, args) => {
    const ks = Object.keys(args);
    try {
      if (f === "voz_tomar_numeros") return { data: JSON.parse(JSON.stringify((await db.query(`select * from public.${f}(${args.p_id ? "$1" : ""})`, Object.values(args))).rows)), error: null };
      const r = await db.query(`select to_jsonb(public.${f}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")})) as v`, Object.values(args));
      return { data: r.rows[0]?.v ?? null, error: null };
    } catch (e) { return { data: null, error: { message: e.message } }; }
  },
  from: (t) => {
    let valor, novo, apagar = false, um = false, cols = "*", fim = ""; const onde = [], ps = [];
    const p = (v) => `$${ps.push(v)}`;
    const q = {
      select: (c) => { cols = c; return q; }, update: (v) => { valor = v; return q; }, insert: (v) => { novo = v; return q; }, delete: () => { apagar = true; return q; }, not: (c) => { onde.push(`${c} is not null`); return q; }, limit: (n) => { fim += ` limit ${n}`; return q; }, order: (c, o) => { fim += ` order by ${c}${o?.ascending === false ? " desc" : ""}`; return q; }, maybeSingle: () => { um = true; return q; },
      eq: (c, v) => { onde.push(`${c}::text = ${p(String(v))}`); return q; }, in: (c, v) => { onde.push(`${c}::text = any(${p(v)})`); return q; },
      like: (c, v) => { onde.push(`${c} like ${p(v)}`); return q; }, lt: (c, v) => { onde.push(`${c} < ${p(v)}`); return q; }, gte: (c, v) => { onde.push(`${c} >= ${p(v)}`); return q; }, range: (de, ate) => { fim += ` limit ${ate - de + 1} offset ${de}`; return q; }, is: (c) => { onde.push(`${c} is null`); return q; },
      then: (ok, ruim) => (async () => {
        try {
          if (novo) { const ks = Object.keys(novo); await db.query(`insert into public.${t} (${ks}) values (${ks.map((k) => p(novo[k]))})`, ps); return { error: null }; }
          if (apagar) { await db.query(`delete from public.${t} where ${onde.join(" and ")}`, ps); return { error: null }; }
          if (valor) { const set = Object.entries(valor).map(([k, v]) => `${k} = ${p(v)}`); await db.query(`update public.${t} set ${set} where ${onde.join(" and ")}`, ps); return { error: null }; }
          const r = JSON.parse(JSON.stringify((await db.query(`select ${cols} from public.${t} where ${onde.join(" and ") || "true"}${fim}`, ps)).rows));
          return { data: um ? r[0] ?? null : r, error: null };
        } catch (e) { return { data: null, error: { message: e.message } }; }
      })().then(ok, ruim),
    };
    return q;
  },
};
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb }));
mock.module("./acesso.server", () => ({ ambienteCobranca: () => "live" }));
mock.module("./segundo-plano.server", () => ({ emSegundoPlano: async () => {} }));
const voz = await import("./voz.server");
const telnyx = await import("./telnyx.server");
const { encryptApiKey } = await import("./whatsapp-ai.server");
const { verificarAvisoLivekit } = await import("./livekit.server");

const env = { url: "wss://teste.local", apiKey: "chave-teste", apiSecret: "segredo-de-teste-com-tamanho-suficiente" };
const fetchReal = globalThis.fetch;
const ENV = ["VOZ_ATIVA", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "VOZ_NUMEROS_ATIVOS", "TELNYX_API_KEY", "LIVEKIT_SIP_ENDPOINT", "WHATSAPP_AI_ENCRYPTION_KEY"];
const antes = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const carteira = async (u = A) => { const r = (await db.query("select saldo, reservado from voz_carteiras where user_id = $1", [u])).rows[0]; return [Number(r?.saldo ?? 0) / REAL, Number(r?.reservado ?? 0) / REAL]; };
const chamadas = async () => (await db.query("select sala, identidade, status, direcao, segundos, custo::float / 1000000 custo, preco_minuto::float / 1000000 preco from voz_chamadas order by criada_em")).rows;
const recarregar = (reais, id = "cs_1", u = A) => voz.creditarRecarga({ id, payment_status: "paid", amount_total: reais * 100, currency: "brl", metadata: { tipo: "voz_recarga", userId: u } });
const telefone = (o = {}) => ({ identity: o.identity ?? "sip_x", kind: "SIP", ...(o.motivo ? { disconnectReason: o.motivo } : {}), attributes: {
  "sip.trunkPhoneNumber": o.linha ?? "+551130000001", "sip.phoneNumber": o.numero ?? "+5511999998888", "sip.callStatus": o.status ?? "dialing",
  ...(o.entrada ? { "sip.ruleID": "SDR_1" } : {}), ...(o.atendida ? { "lk.sip.answerTime": String(o.atendida) } : {}) } });
const aviso = (event, sala, participant, em = Date.now()) => voz.receberAvisoLivekit(env, { event, room: { name: sala }, createdAt: String(Math.floor(em / 1000)), ...(participant ? { participant } : {}) });
const ligar = (o = {}) => voz.autorizarLigacao(A, { linhaId: LA, destino: "+5511999998888", origem: "pc", ...o });

// Telnyx simulada: guarda o que foi criado e responde no formato da documentação.
let tx, lk;
const EXIGIDAS = ["0ba49bfa-8a0b-4e38-95ba-f1291507fad4", "1b543072-47c2-4cc9-be25-d003dd9a8f95", "2708e569-696a-4fc7-9305-5fdb3eb9c7dd", "700349ef-5a32-4d48-8383-96c0b7982678", "939ec88b-f615-49bb-a3b6-c725457cd538", "b0075437-6966-4c79-ae8d-39e981e55ac7"];
function novaOperadora() {
  tx = { chamadas: [], livres: ["+551131110001", "+551131110002"], conexoes: [], fqdns: [], grupos: {}, pedidos: [], numeros: [], exigidas: EXIGIDAS, falhar: {}, saldo: "42.50", custo: "3.00" };
  lk = { InboundTrunk: [], OutboundTrunk: [], DispatchRule: [] };
}
async function operadora(caminho, o) {
  const metodo = o.method, corpo = o.body ? JSON.parse(o.body) : null;
  const u = new URL(`https://x${caminho}`), rota = `${metodo} ${u.pathname.replace(/^\/v2/, "")}`, f = (k) => u.searchParams.get(`filter${k}`);
  tx.chamadas.push([rota, corpo]);
  expect(o.headers.Authorization).toBe("Bearer chave-de-teste");
  const ok = (data) => Response.json({ data });
  const quebra = Object.keys(tx.falhar).find((k) => rota.startsWith(k));
  if (quebra && tx.falhar[quebra] !== "depois") return Response.json({ errors: [{ code: "1", title: tx.falhar[quebra] }] }, { status: 422 });
  if (rota === "GET /available_phone_numbers") return ok(tx.livres.filter((n) => n.startsWith(`+55${f("[national_destination_code]")}`)).map((n) => ({ phone_number: n, cost_information: { currency: "USD", monthly_cost: tx.custo, upfront_cost: "3.00" } })));
  if (rota === "GET /outbound_voice_profiles") return ok([{ id: "p0", enabled: true, whitelisted_destinations: ["US"] }, { id: "p1", enabled: true, whitelisted_destinations: ["BR"] }]);
  if (rota === "GET /fqdn_connections") return ok(tx.conexoes);
  if (rota === "POST /fqdn_connections") { const c = { ...corpo, id: `c${tx.conexoes.length + 1}` }; tx.conexoes.push(c); return ok(c); }
  if (/^PATCH \/fqdn_connections\/c1\/fqdn_authentication$/.test(rota)) { tx.acesso = corpo; return ok({}); }
  if (rota === "GET /fqdns") return ok(tx.fqdns);
  if (rota === "POST /fqdns") { tx.fqdns.push(corpo); return ok(corpo); }
  if (rota === "POST /requirement_groups") { const g = { ...corpo, id: `g${Object.keys(tx.grupos).length + 1}`, regulatory_requirements: tx.exigidas.map((requirement_id) => ({ requirement_id })) }; tx.grupos[g.id] = g; return ok(g); }
  if (rota.startsWith("PATCH /requirement_groups/")) { tx.grupos[rota.split("/").pop()].regulatory_requirements = corpo.regulatory_requirements; return ok({}); }
  if (rota === "POST /addresses") return ok({ id: "end1" });
  if (rota === "POST /documents") return ok({ id: `doc-${corpo.filename}` });
  if (rota === "GET /number_orders") return ok(tx.pedidos.filter((p) => p.customer_reference === f("[customer_reference]")));
  if (rota === "POST /number_orders") {
    const p = { id: `o${tx.pedidos.length + 1}`, status: "pending", customer_reference: corpo.customer_reference, sub_number_orders_ids: ["s1"], phone_numbers: [{ phone_number: corpo.phone_numbers[0].phone_number, requirements_status: "requirement-info-under-review" }] };
    tx.pedidos.push(p);
    if (tx.falhar["POST /number_orders"]) { delete tx.falhar["POST /number_orders"]; throw new Error("conexão caiu"); }
    return ok(p);
  }
  if (rota.startsWith("GET /number_orders/")) return ok(tx.pedidos.find((p) => p.id === rota.split("/").pop()));
  if (rota === "POST /sub_number_orders/s1/requirement_group") return ok({});
  if (rota === "GET /phone_numbers") return ok(tx.numeros.filter((n) => n.phone_number === f("[phone_number]")));
  if (rota.startsWith("PATCH /phone_numbers/")) { Object.assign(tx.numeros.find((n) => n.id === rota.split("/").pop()), corpo); return ok({}); }
  if (rota.startsWith("DELETE /phone_numbers/")) { const id = rota.split("/").pop(); if (!tx.numeros.some((n) => n.id === id)) return Response.json({ errors: [{ code: "10005" }] }, { status: 404 }); tx.numeros = tx.numeros.filter((n) => n.id !== id); return ok({}); }
  if (rota === "GET /balance") return ok({ available_credit: tx.saldo });
  throw new Error(rota);
}
const chamou = (rota) => tx.chamadas.filter(([r]) => r === rota).length;

describe.skipIf(!pg)("banco", () => {
  beforeAll(async () => {
    db = new pg.PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key); grant usage on schema public to service_role, anon;
      create table assinaturas (user_id uuid, price_id text, status text, environment text, current_period_end timestamptz);
      create table configuracoes_sip (id uuid primary key default gen_random_uuid(), user_id uuid not null, telefone_associado text not null, livekit_trunk_id text, sip_trunk_id text, nome_identificacao text not null default '', sip_host text not null default '', sip_usuario text not null default '', sip_senha text not null default '');
      create table atendentes_ia (user_id uuid, sip_trunk_id text, telefone text, usar_ia boolean, voz_id text, prompt text not null default '');
      create table whatsapp_ai_agents (id uuid primary key default gen_random_uuid(), user_id uuid, name text, knowledge text not null default '', quando_redirecionar text not null default '', assuntos jsonb not null default '[]', language text);`);
    const sql = readFileSync(`${import.meta.dir}/../../docs/migrations/20261225_plano_voz.sql`, "utf8");
    await db.exec(sql); await db.exec(sql);
    const sqlIa = readFileSync(`${import.meta.dir}/../../docs/migrations/20261227_ligacao_ia.sql`, "utf8");
    await db.exec(sqlIa); await db.exec(sqlIa);
    const sqlCampanhas = readFileSync(`${import.meta.dir}/../../docs/migrations/20261227_campanhas_ia.sql`, "utf8");
    await db.exec(sqlCampanhas); await db.exec(sqlCampanhas);
    const sqlAgente = readFileSync(`${import.meta.dir}/../../docs/migrations/20261228_voz_do_agente.sql`, "utf8");
    await db.exec(sqlAgente); await db.exec(sqlAgente);
    const sqlRecepcao = readFileSync(`${import.meta.dir}/../../docs/migrations/20261229_recepcionista_agente.sql`, "utf8");
    await db.exec(sqlRecepcao); await db.exec(sqlRecepcao);
    globalThis.fetch = async (url, o) => {
      if (String(url).startsWith("https://api.telnyx.com/")) return operadora(String(url).slice(25), o);
      const corpo = JSON.parse(o.body), metodo = String(url).split("/").pop();
      if (falhaLivekit) return new Response("fora", { status: 503 });
      if (metodo === "ListRooms") return Response.json({ rooms: Object.keys(salas).map((name) => ({ name })) });
      if (metodo === "ListParticipants") return Response.json({ participants: salas[corpo.room] ?? [] });
      if (metodo === "DeleteRoom") { removidas.push(corpo.room); delete salas[corpo.room]; return Response.json({}); }
      if (metodo === "CreateRoom") { criadas.push(corpo); if (atendente) salas[corpo.name] = [{ identity: "agent-1", kind: "AGENT" }]; return Response.json({}); }
      if (metodo === "RemoveParticipant") { desligadas.push([corpo.room, corpo.identity]); return Response.json({}); }
      if (metodo === "CreateSIPParticipant") { if (falhaDiscar === "ocupado") return new Response("busy", { status: 486 }); if (falhaDiscar) return new Response("trunk not found", { status: 404 }); discadas.push(corpo); return Response.json({}); }
      const sip = /^(List|Create|Delete)SIP(InboundTrunk|OutboundTrunk|DispatchRule|Trunk)$/.exec(metodo);
      if (sip?.[1] === "List") return Response.json({ items: lk[sip[2]] });
      if (metodo === "CreateSIPOutboundTrunk") { const t = { ...corpo.trunk, sip_trunk_id: `ST_${lk.OutboundTrunk.length + 1}` }; lk.OutboundTrunk.push(t); return Response.json(t); }
      if (metodo === "DeleteSIPDispatchRule") { lk.DispatchRule = lk.DispatchRule.filter((x) => x.sip_dispatch_rule_id !== corpo.sip_dispatch_rule_id); return Response.json({}); }
      if (metodo === "DeleteSIPTrunk") { for (const k of ["InboundTrunk", "OutboundTrunk"]) lk[k] = lk[k].filter((x) => x.sip_trunk_id !== corpo.sip_trunk_id); return Response.json({}); }
      throw new Error(metodo);
    };
    process.env.LIVEKIT_URL = env.url; process.env.LIVEKIT_API_KEY = env.apiKey; process.env.LIVEKIT_API_SECRET = env.apiSecret;
  });
  afterAll(() => { globalThis.fetch = fetchReal; for (const k of ENV) if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; });
  beforeEach(async () => {
    salas = {}; removidas = []; criadas = []; discadas = []; desligadas = []; falhaDiscar = false; atendente = true; novaOperadora(); falhaLivekit = false; process.env.VOZ_ATIVA = "1";
    Object.assign(process.env, { VOZ_NUMEROS_ATIVOS: "1", TELNYX_API_KEY: "chave-de-teste", LIVEKIT_SIP_ENDPOINT: "sip:teste.sip.local", WHATSAPP_AI_ENCRYPTION_KEY: "cifra-de-teste-com-tamanho-suficiente" });
    await db.exec("update voz_operadora set conexao_id = null, acesso_cifrado = null, montando_em = null, saldo = null, saldo_em = null, ddds = '[]', ddds_em = null");
    await db.exec(`truncate auth.users cascade; truncate assinaturas, configuracoes_sip, atendentes_ia; insert into auth.users values ('${A}'), ('${B}');
      insert into assinaturas values ('${A}', 'omniasyn_voz_mensal', 'active', 'live', now() + interval '10 days'), ('${B}', 'whatsapp_oficial_mensal', 'active', 'live', now() + interval '10 days');
      insert into configuracoes_sip (id, user_id, telefone_associado, livekit_trunk_id) values ('${LA}', '${A}', '+551130000001', 'ST_A'), ('${LB}', '${B}', '+551130000002', 'ST_B');
      insert into voz_numeros (id, user_id, tipo, ddd, status, numero, mensal, pago_ate) values (gen_random_uuid(), '${A}', 'fixo', '11', 'ativo', '+551130000001', 15000000, now() + interval '20 days');`);
  });

  test("desligado: nada é conferido nem cobrado", async () => {
    delete process.env.VOZ_ATIVA;
    expect(await ligar()).toBeNull();
    expect(await voz.autorizarCampanha(B, { linhaId: LB, telefones: ["+1"], simultaneas: 50 })).toBeNull();
    await aviso("participant_joined", "s1", telefone());
    expect(await voz.acompanharLigacoes()).toEqual({ ligacoes: 0 });
    expect([await chamadas(), removidas]).toEqual([[], []]);
  });
  test("Pix entra uma vez só, e só quando pago", async () => {
    await voz.creditarRecarga({ id: "cs_9", payment_status: "unpaid", amount_total: 5000, currency: "brl", metadata: { tipo: "voz_recarga", userId: A } });
    await voz.creditarRecarga({ id: "cs_8", payment_status: "paid", amount_total: 25000, currency: "brl", metadata: { userId: A } }); // assinatura comum
    expect(await carteira()).toEqual([0, 0]);
    await recarregar(50); await recarregar(50);
    expect(await carteira()).toEqual([50, 0]);
  });
  test("Pix devolvido sai do saldo sem negativar", async () => {
    await recarregar(50);
    const c = { id: "ch_1", amount_refunded: 2000, metadata: { tipo: "voz_recarga", userId: A } };
    await voz.estornarRecarga(c, { amount_refunded: 0 }); await voz.estornarRecarga(c, { amount_refunded: 0 });
    expect(await carteira()).toEqual([30, 0]);
    await voz.estornarRecarga({ ...c, amount_refunded: 9000 }, { amount_refunded: 2000 });
    expect(await carteira()).toEqual([0, 0]);
  });
  test("recusa sem plano, sem saldo, exterior, linha de outra conta e número suspenso", async () => {
    expect((await ligar()).motivo).toBe("saldo");
    await recarregar(50);
    expect((await ligar({ destino: "+14155550100" })).motivo).toBe("destino");
    expect((await ligar({ linhaId: LB })).motivo).toBe("linha");
    expect((await voz.autorizarLigacao(B, { linhaId: LB, destino: "+5511999998888", origem: "pc" })).motivo).toBe("plano");
    await db.exec("update voz_numeros set status = 'suspenso'");
    expect((await ligar()).motivo).toBe("numero");
    await db.exec("update voz_numeros set status = 'ativo'; update assinaturas set status = 'canceled', current_period_end = now() - interval '1 day'");
    expect((await ligar()).motivo).toBe("plano");
  });
  test("plano pago no ambiente de teste não libera ligação real", async () => {
    await recarregar(50); await db.exec("update assinaturas set environment = 'sandbox'");
    expect((await ligar()).motivo).toBe("plano");
  });
  test("ligação pelo computador: reserva, cobra 3 minutos por 2min05 e libera o resto", async () => {
    await recarregar(20);
    const r = await ligar({ sala: "ligacao-pc-1", identidade: "telefone-5511999998888" });
    expect([r.ok, r.maxSegundos]).toEqual([true, 3600]);
    expect(await carteira()).toEqual([20, 0.2]);
    const t0 = Date.now() - 125_000;
    const t = telefone({ identity: "telefone-5511999998888", atendida: t0, status: "hangup" });
    await aviso("participant_joined", "ligacao-pc-1", telefone({ identity: "telefone-5511999998888" }));
    await aviso("participant_left", "ligacao-pc-1", t, Date.now());
    await aviso("participant_left", "ligacao-pc-1", t, Date.now());
    await aviso("room_finished", "ligacao-pc-1");
    expect((await chamadas()).map((c) => [c.status, c.custo])).toEqual([["encerrada", 0.6]]);
    expect(await carteira()).toEqual([19.4, 0]);
  });
  test("tempo máximo da ligação acompanha o saldo", async () => {
    await recarregar(20); await db.exec("update voz_carteiras set saldo = 700000");
    expect((await ligar()).maxSegundos).toBe(180);
  });
  test("não atendida, ocupada ou falha não cobra", async () => {
    await recarregar(20);
    await ligar({ sala: "s1", identidade: "sip_x" });
    await aviso("participant_left", "s1", telefone({ motivo: "USER_UNAVAILABLE", status: "hangup" }));
    expect((await chamadas())[0].status).toBe("nao_atendida");
    expect(await carteira()).toEqual([20, 0]);
  });
  test("ligação do assistente: aviso chega antes da resposta do servidor e não duplica", async () => {
    await recarregar(20);
    const r = await ligar({ origem: "ia" });
    await aviso("participant_joined", "sala-ia", telefone());
    await voz.informarSala(r.id, "outra-sala");
    expect((await chamadas()).map((c) => [c.sala, c.identidade])).toEqual([["sala-ia", "sip_x"]]);
    expect(await carteira()).toEqual([20, 0.2]);
  });
  test("ligação do assistente: resposta do servidor chega antes do aviso", async () => {
    await recarregar(20);
    const r = await ligar({ origem: "ia" });
    await voz.informarSala(r.id, "sala-ia");
    await aviso("participant_joined", "sala-ia", telefone());
    expect((await chamadas()).map((c) => [c.sala, c.identidade])).toEqual([["sala-ia", "sip_x"]]);
  });
  test("no máximo duas ligações feitas ao mesmo tempo", async () => {
    await recarregar(50);
    expect([(await ligar()).ok, (await ligar({ destino: "+5511999997777" })).ok, (await ligar({ destino: "+5511999996666" })).motivo]).toEqual([true, true, "simultaneas"]);
  });
  test("recebida: identifica a conta, cobra tarifa de recebimento; sem saldo ou sem plano, cai", async () => {
    await aviso("participant_joined", "r0", telefone({ entrada: true }));
    expect(removidas).toEqual(["r0"]);
    await aviso("participant_joined", "rb", telefone({ entrada: true, linha: "+551130000002" }));
    expect(removidas).toEqual(["r0", "rb"]);
    await recarregar(20);
    await aviso("participant_joined", "r1", telefone({ entrada: true, status: "active" }));
    await db.exec("update voz_chamadas set atendida_em = now() - interval '61 seconds'");
    await aviso("participant_left", "r1", telefone({ entrada: true, status: "hangup" }));
    expect((await chamadas()).map((c) => [c.direcao, c.preco, c.custo])).toEqual([["entrada", 0.1, 0.2]]);
    expect(await carteira()).toEqual([19.8, 0]);
  });
  const recepcionista = (voz, usarIa = true, u = A, tel = "+551130000001") => db.query("insert into atendentes_ia (user_id, sip_trunk_id, telefone, usar_ia, voz_id) values ($1, 'ST_A', $2, $3, $4)", [u, tel, usarIa, voz]);
  const precoRecebida = async (sala = "r1") => { await aviso("participant_joined", sala, telefone({ entrada: true, status: "active" })); return (await chamadas()).find((c) => c.sala === sala)?.preco; };
  test("recebida com IA: o preço é o da voz, antes e depois das 20 horas", async () => {
    await recarregar(100);
    for (const [i, [voz, preco]] of [["google/gemini-live-1:Kore", 0.3], ["rime/coda:rio", 0.3], [null, 0.3]].entries()) {
      await db.exec("truncate atendentes_ia"); await recepcionista(voz);
      expect(await precoRecebida(`v${i}`)).toBe(preco);
    }
    await db.query("insert into voz_chamadas (user_id, sala, direcao, preco_minuto, status, atendida_em, encerrada_em, segundos) values ($1, 'antiga', 'saida', 0, 'encerrada', now(), now(), 72000)", [A]);
    expect(await precoRecebida("depois")).toBe(0.3);
  });
  test("recebida com IA em linha própria paga o preço da voz; sem IA, não paga dentro das horas", async () => {
    await recarregar(20); await db.exec("delete from voz_numeros"); await recepcionista("xai/tts-1:ara");
    expect(await precoRecebida("com")).toBe(0.3);
    await db.exec("update atendentes_ia set usar_ia = false");
    expect(await precoRecebida("sem")).toBe(0);
  });
  test("recebida sem IA ou configurada em outra conta usa a tarifa comum; ligação feita não muda", async () => {
    await recarregar(20); await recepcionista("rime/coda:rio", true, B);
    expect(await precoRecebida("outra")).toBe(0.1);
    await recepcionista("rime/coda:rio", false);
    expect(await precoRecebida("sem")).toBe(0.1);
    await db.exec("update atendentes_ia set usar_ia = true; truncate voz_chamadas cascade"); await ligar({ sala: "s1", identidade: "sip_x" });
    expect((await chamadas()).find((c) => c.sala === "s1").preco).toBe(0.2);
  });
  test("recebida com IA cai quando o saldo não cobre o primeiro minuto da voz", async () => {
    await recarregar(20); await db.exec("update voz_carteiras set saldo = 250000"); await recepcionista("rime/coda:rio");
    await aviso("participant_joined", "r1", telefone({ entrada: true, status: "active" }));
    expect(removidas).toEqual(["r1"]);
  });
  test("conta isenta não paga pela voz", async () => {
    await recarregar(20); await db.exec("update voz_carteiras set isento = true"); await recepcionista("rime/coda:rio");
    expect(await precoRecebida()).toBe(0);
  });
  const audio = (sala, identity, em) => aviso("track_published", sala, { identity }, em);
  test("recebida: conta desde que a IA abre o áudio, mesmo sem o LiveKit marcar atendida", async () => {
    await recarregar(20); const inicio = Date.now() - 70_000;
    salas = { r1: [telefone({ entrada: true, status: "ringing" })] };
    await aviso("participant_joined", "r1", salas.r1[0]);
    await audio("r1", "sip_x", inicio - 5_000);
    expect((await db.query("select atendida_em from voz_chamadas")).rows[0].atendida_em).toBeNull();
    await audio("r1", "agente", inicio);
    await audio("r1", "agente", inicio + 40_000);
    await aviso("participant_left", "r1", telefone({ entrada: true, status: "hangup" }));
    const [c] = await chamadas();
    expect([c.status, c.custo, c.segundos >= 69 && c.segundos <= 72]).toEqual(["encerrada", 0.2, true]);
  });
  test("aviso de áudio que chega antes do registro também vale; ligação feita e reunião são ignoradas", async () => {
    await recarregar(20);
    salas = { r1: [telefone({ entrada: true, status: "ringing" })], s1: [telefone({ identity: "sip_y", status: "ringing" })], "reuniao-1": [telefone({ entrada: true })] };
    for (const s of Object.keys(salas)) await audio(s, "agente");
    expect((await chamadas()).map((c) => c.sala)).toEqual(["r1"]);
    expect((await db.query("select atendida_em from voz_chamadas")).rows[0].atendida_em).not.toBeNull();
    salas = {}; await audio("r9", "agente");
    expect((await chamadas()).length).toBe(1);
  });
  const DADOS = { telefone_destino: "+5511999998888", id_configuracao_sip: LA, nome: "Ana", objetivo: "Confirmar com [nome].", sucesso: "Confirmou.", saudacao: "Oi, [nome]!", voz_id: "rime/coda:rio", velocidade: "normal", jeito: "formal" };
  const ligarIa = async (o = {}, u = A) => (await import("./ligacao-ia.server")).ligarComIa(u, { ...DADOS, ...o }, "Conhecimento.", 50);
  test("IA liga: disca pela linha, leva o propósito e cobra a tarifa mais o adicional da voz", async () => {
    await recarregar(20);
    const r = await ligarIa();
    expect(r.ok).toBe(true);
    const config = JSON.parse(criadas[0].metadata);
    expect([config.tipo, config.nome, config.objetivo, config.saudacao, config.voz_id, config.jeito, config.conhecimento]).toEqual(["saida", "Ana", "Confirmar com Ana.", "Oi, Ana!", "rime/coda:rio", "formal", "Conhecimento."]);
    expect([discadas[0].sip_trunk_id, discadas[0].sip_call_to, discadas[0].room_name]).toEqual(["ST_A", "+5511999998888", criadas[0].name]);
    expect(criadas[0].name).toMatch(/^ligacao-ia-/);
    const linha = (await db.query("select origem, objetivo, preco_minuto::float / 1000000 p from voz_chamadas")).rows;
    expect(linha).toEqual([{ origem: "ia", objetivo: "Confirmar com Ana.", p: 0.4 }]);
    // O aviso do LiveKit encontra o mesmo registro, sem abrir outro.
    await aviso("participant_joined", criadas[0].name, telefone({ identity: discadas[0].participant_identity }));
    expect((await chamadas()).length).toBe(1);
  });
  test("IA liga: linha de outra conta, sem saldo ou discagem recusada não deixam reserva", async () => {
    expect((await ligarIa()).ok).toBe(false);
    await recarregar(20);
    expect((await ligarIa({ id_configuracao_sip: LB })).ok).toBe(false);
    expect(discadas).toEqual([]);
    falhaDiscar = true;
    const r = await ligarIa();
    expect([r.ok, /tronco/i.test(r.erro), removidas.length]).toEqual([false, true, 2]);
    expect(await carteira()).toEqual([20, 0]);
  });
  test("IA liga: com o atendente desligado, não disca nem deixa reserva", async () => {
    await recarregar(20); atendente = false;
    const r = await ligarIa();
    expect([r.ok, /atendente/i.test(r.erro), discadas, removidas.length]).toEqual([false, true, [], 1]);
    expect(await carteira()).toEqual([20, 0]);
  });
  test("desligar tira só o telefone, para a IA ainda gravar o resumo; outra conta não desliga", async () => {
    await recarregar(20); const { sala, id } = await ligarIa();
    const { desligarIa } = await import("./ligacao-ia.server");
    expect((await desligarIa(B, id)).ok).toBe(false);
    expect(desligadas).toEqual([]);
    expect((await desligarIa(A, id)).ok).toBe(true);
    expect([desligadas, removidas]).toEqual([[[sala, discadas[0].participant_identity]], []]);
  });
  test("resultado da IA chega com a sala encerrada, mesmo depois de a ligação fechar", async () => {
    await recarregar(20); const { sala } = await ligarIa();
    await aviso("participant_left", sala, telefone({ identity: discadas[0].participant_identity, atendida: Date.now() - 30_000 }));
    await voz.receberAvisoLivekit(env, { event: "room_finished", room: { name: sala, metadata: '{"resultado":"nao_ligar","resumo":"Pediu para sair."}' }, createdAt: String(Math.floor(Date.now() / 1000)) });
    expect((await db.query("select status, resultado, resumo from voz_chamadas")).rows).toEqual([{ status: "encerrada", resultado: "nao_ligar", resumo: "Pediu para sair." }]);
    // Quem pediu para não receber ligações não é chamado de novo pela IA; pela pessoa, sim. Outra conta não é afetada.
    const r = await ligarIa();
    expect([r.ok, /pediu para não receber/.test(r.erro)]).toEqual([false, true]);
    expect((await ligar()).ok).toBe(true);
  });
  test("sala encerrada sem resultado ou de outra origem não grava nada", async () => {
    await recarregar(20); await ligar({ sala: "s1", identidade: "sip_x" });
    await voz.receberAvisoLivekit(env, { event: "room_finished", room: { name: "s1", metadata: '{"resultado":"cumprido","resumo":"x"}' } });
    expect((await db.query("select resultado from voz_chamadas")).rows).toEqual([{ resultado: null }]);
  });
  test("fechar de novo, mais tarde, não muda a cobrança", async () => {
    await recarregar(20); const r = await ligar({ sala: "s1", identidade: "sip_x" });
    await db.exec("update voz_chamadas set atendida_em = now() - interval '10 minutes'");
    await voz.encerrarChamada(r.id, new Date(Date.now() - 9.5 * 60_000));
    await voz.encerrarChamada(r.id);
    expect((await chamadas()).map((c) => c.custo)).toEqual([0.2]);
    expect(await carteira()).toEqual([19.8, 0]);
  });
  test("linha desconhecida não é derrubada nem cobrada", async () => {
    await aviso("participant_joined", "x", telefone({ linha: "+551139999999" }));
    expect([removidas, await chamadas()]).toEqual([[], []]);
  });
  test("saldo acaba no meio: a ligação cai, o saldo zera e nunca fica negativo", async () => {
    await recarregar(20); await db.exec("update voz_carteiras set saldo = 400000");
    await ligar({ sala: "s1", identidade: "sip_x" });
    salas = { s1: [telefone({ atendida: Date.now() - 30_000, status: "active" })] };
    await voz.acompanharLigacoes(1);
    expect([removidas, await carteira()]).toEqual([[], [0.4, 0.2]]);
    await db.exec("update voz_chamadas set atendida_em = now() - interval '110 seconds'");
    await voz.acompanharLigacoes(1);
    expect(removidas).toEqual(["s1"]);
    expect(await carteira()).toEqual([0, 0]);
    // Rotina atrasada: falou 10 minutos com saldo para um. Cobra só o que havia.
    await db.exec("truncate voz_chamadas cascade; update voz_carteiras set saldo = 200000"); removidas = [];
    await ligar({ sala: "s2", identidade: "sip_x" });
    salas = { s2: [telefone({ atendida: Date.now() - 600_000, status: "active" })] };
    await voz.acompanharLigacoes(1);
    expect([removidas, await carteira()]).toEqual([["s2"], [0, 0]]);
  });
  test("limite diário segura o gasto mesmo com saldo", async () => {
    await recarregar(100); await db.exec("update voz_carteiras set limite_diario = 1000000");
    await ligar({ sala: "s1", identidade: "sip_x" });
    await aviso("participant_left", "s1", telefone({ atendida: Date.now() - 290_000 }));
    expect(await carteira()).toEqual([99, 0]);
    expect((await ligar()).motivo).toBe("limite_diario");
  });
  test("depois de 20 horas no mês, a tarifa muda", async () => {
    await recarregar(100);
    await db.query("insert into voz_chamadas (user_id, sala, direcao, preco_minuto, status, atendida_em, encerrada_em, segundos) values ($1, 'antiga', 'saida', 0, 'encerrada', now(), now(), 72000)", [A]);
    await ligar({ sala: "s1", identidade: "sip_x" });
    expect((await chamadas()).find((c) => c.sala === "s1").preco).toBe(0.35);
  });
  test("linha própria não paga por minuto dentro das horas, mesmo sem saldo", async () => {
    await db.exec("delete from voz_numeros");
    expect((await ligar({ sala: "s1", identidade: "sip_x" })).ok).toBe(true);
    await aviso("participant_left", "s1", telefone({ atendida: Date.now() - 90_000 }));
    expect((await chamadas()).map((c) => [c.custo, c.segundos >= 90])).toEqual([[0, true]]);
  });
  test("conta isenta liga sem plano e sem saldo", async () => {
    await db.query("insert into voz_carteiras (user_id, isento) values ($1, true)", [B]);
    expect((await voz.autorizarLigacao(B, { linhaId: LB, destino: "+5511999998888", origem: "pc" })).ok).toBe(true);
  });
  test("aviso perdido: a rotina acha a ligação e depois encerra", async () => {
    await recarregar(20);
    salas = { perdida: [telefone({ atendida: Date.now() - 10_000, status: "active" })], "reuniao-x": [telefone()] };
    await voz.acompanharLigacoes(1);
    expect((await chamadas()).map((c) => [c.sala, c.status])).toEqual([["perdida", "aberta"]]);
    salas = {}; await db.exec("update voz_chamadas set criada_em = now() - interval '5 minutes'");
    await voz.acompanharLigacoes(1);
    expect((await chamadas())[0].status).toBe("encerrada");
    expect((await carteira())[1]).toBe(0);
  });
  test("LiveKit fora do ar não encerra nem derruba ligação", async () => {
    await recarregar(20); await ligar({ sala: "s1", identidade: "sip_x" });
    await db.exec("update voz_chamadas set criada_em = now() - interval '5 minutes'"); falhaLivekit = true;
    await voz.acompanharLigacoes(1);
    expect((await chamadas())[0].status).toBe("aberta");
  });
  const AG = "cccccccc-0000-4000-8000-000000000003", KORE = { voz_id: "google/gemini-live-1:Kore", velocidade: "devagar", jeito: "formal" };
  const agente = () => import("./agente-ligacao.server");
  const criarAgente = () => db.exec(`truncate whatsapp_ai_agents cascade; insert into whatsapp_ai_agents (id, user_id, name, knowledge, language) values ('${AG}', '${A}', 'Luna', 'Somos a Clínica Sorriso.', 'es')`);
  test("agente: a voz fica salva nele e vai com o prompt; outra conta não lê nem muda", async () => {
    await criarAgente(); const { agenteDaLigacao, salvarVozDoAgente } = await agente();
    expect((await agenteDaLigacao(A, AG)).voz.velocidade).toBe("normal"); // ainda sem voz escolhida
    await salvarVozDoAgente(A, AG, KORE); await salvarVozDoAgente(B, AG, { ...KORE, jeito: "animado" });
    expect(await agenteDaLigacao(A, AG)).toEqual({ prompt: "Somos a Clínica Sorriso.", voz: KORE, agente: { nome: "Luna", idioma: "es" } });
    await expect(agenteDaLigacao(B, AG)).rejects.toThrow("não encontrado");
    expect(await agenteDaLigacao(A, undefined)).toBeNull();
  });
  test("agente: sem a coluna no banco, só reclama de quem mudou a voz, e a ligação continua", async () => {
    await criarAgente(); const { agenteDaLigacao, salvarVozDoAgente } = await agente(); const { VOZ_DO_AGENTE } = await import("./ligacao-ia");
    await db.exec("alter table whatsapp_ai_agents rename column voz to voz_x");
    try {
      await salvarVozDoAgente(A, AG, VOZ_DO_AGENTE);
      await expect(salvarVozDoAgente(A, AG, KORE)).rejects.toThrow("20261228_voz_do_agente.sql");
      expect((await agenteDaLigacao(A, AG)).voz).toEqual(VOZ_DO_AGENTE);
    } finally { await db.exec("alter table whatsapp_ai_agents rename column voz_x to voz"); }
  });
  test("campanha: confere simultâneas, lista, saldo e plano", async () => {
    const c = (o = {}, u = A) => voz.autorizarCampanha(u, { linhaId: u === A ? LA : LB, telefones: ["+5511999998888"], simultaneas: 2, ...o });
    expect(await c()).toContain("Saldo"); await recarregar(20);
    expect(await c()).toBeNull();
    expect(await c({ simultaneas: 3 })).toContain("até 2");
    expect(await c({ telefones: ["+5511999998888", "+14155550100"] })).toContain("1 contato");
    expect(await c({}, B)).toContain("Voz");
    await aviso("participant_joined", "camp", telefone({ numero: "+14155550100" }));
    expect(removidas).toEqual(["camp"]);
  });
  const PROPOSITO = { objetivo: "Confirmar com [nome] [dia].", sucesso: "", contexto: "", saudacao: "Oi, [nome]!", voz_id: "google/gemini-live-1:Kore", velocidade: "normal", jeito: "formal", transferencia: "" };
  const TARDE = new Date("2026-12-28T15:00:00Z"); // segunda-feira, meio-dia em Brasília
  const contato = (n, o = {}) => ({ nome: `P${n}`, telefone: `+551199999000${n}`, campos: { dia: `dia ${n}` }, ...o });
  const camp = () => import("./campanha-ia.server");
  const criarCamp = async (o = {}, u = A, em = TARDE) => (await camp()).criarCampanhaIa(u, { nome: "Teste", id_configuracao_sip: LA, proposito: PROPOSITO, simultaneas: 2, inicio: "agora", tentativas: 2, contatos: [contato(1), contato(2), contato(3)], ...o }, "", em);
  const rodar = async (em = TARDE) => (await camp()).rodarCampanhas({ voltas: 1, intervaloMs: 0, agora: () => em, esperaAtendente: 30 });
  const contatosCamp = async () => (await db.query("select nome, status, tentativas from voz_campanha_contatos order by ordem")).rows.map((c) => `${c.nome} ${c.status} ${c.tentativas}`);
  const situacaoCamp = async () => (await db.query("select status, motivo from voz_campanhas")).rows[0];
  const terminar = async (i, { resultado, atendeu = true } = {}) => {
    const d = discadas[i];
    await aviso("participant_left", d.room_name, telefone({ identity: d.participant_identity, ...(atendeu ? { atendida: Date.now() - 20_000 } : {}) }));
    await voz.receberAvisoLivekit(env, { event: "room_finished", room: { name: d.room_name, metadata: resultado ? JSON.stringify({ resultado, resumo: "Resumo." }) : "{}" } });
  };
  test("campanha: disca 2 por vez, com o texto de cada contato, e conclui quando a fila acaba", async () => {
    await recarregar(20);
    expect((await criarCamp()).ok).toBe(true);
    await rodar(); await rodar();
    expect(discadas.map((d) => d.sip_call_to).sort()).toEqual(["+5511999990001", "+5511999990002"]);
    expect(criadas.map((c) => JSON.parse(c.metadata).objetivo).sort()).toEqual(["Confirmar com P1 dia 1.", "Confirmar com P2 dia 2."]);
    await terminar(0, { resultado: "cumprido" }); await terminar(1, { resultado: "nao_ligar" });
    await rodar();
    expect(discadas.length).toBe(3);
    await terminar(2, { resultado: "nao_cumprido" }); await rodar();
    expect((await contatosCamp()).sort()).toEqual(["P1 concluido 1", "P2 concluido 1", "P3 concluido 1"].map((x) => x === `${JSON.parse(criadas.find((c) => c.name === discadas[1].room_name).metadata).nome} concluido 1` ? x.replace("concluido", "nao_ligar") : x));
    expect((await situacaoCamp()).status).toBe("concluida");
    const [l] = await (await camp()).listarCampanhasIa(A);
    expect([l.total, l.na_fila, l.cumpridos, l.custo / REAL]).toEqual([3, 0, 1, 1.2]);
    expect(await (await camp()).listarCampanhasIa(B)).toEqual([]);
    expect(await (await camp()).listarContatosIa(B, l.id)).toEqual([]);
    expect((await (await camp()).listarContatosIa(A, l.id)).map((c) => c.resumo)).toEqual(["Resumo.", "Resumo.", "Resumo."]);
  });
  test("campanha: finalização e redirecionamento chegam à IA, com o texto de cada contato", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)], proposito: { ...PROPOSITO, despedida: "Até [dia], [nome]!", quando_transferir: "[nome] quiser um atendente", transferencia: "+5511988887777" } }); await rodar();
    expect(JSON.parse(criadas[0].metadata)).toMatchObject({ despedida: "Até dia 1, P1!", quando_transferir: "P1 quiser um atendente", numero_transferencia_padrao: "+5511988887777" });
  });
  const N1 = "+5511988887771", N2 = "+5511988887772";
  /** O atendente humano entrando (ou saindo) da sala da ligação i. */
  const humano = (i, numero, evento = "participant_joined", o = {}) => aviso(evento, discadas[i].room_name, telefone({ identity: `atendente-${numero.slice(1)}`, numero, ...o }));
  const comNumeros = (transferencias, enquanto_atende) => ({ proposito: { ...PROPOSITO, transferencias, enquanto_atende } });
  test("redirecionamento: a sala leva os números na ordem e o tronco; o primeiro serve ao atendente antigo", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)], ...comNumeros([N1, N2], "proximo") }); await rodar();
    expect(JSON.parse(criadas[0].metadata)).toMatchObject({ redirecionamentos: [N1, N2], tronco: "ST_A", numero_transferencia_padrao: N1 });
  });
  test("redirecionamento: um número só segura a lista até a conversa acabar, e entra no custo da campanha", async () => {
    await recarregar(20); const { id } = await criarCamp({ simultaneas: 1, ...comNumeros([N1], "proximo") }); await rodar();
    await humano(0, N1); await rodar(); await rodar();
    expect(discadas.length).toBe(1);
    expect((await (await camp()).listarCampanhasIa(A))[0].atendendo).toBe(1);
    await humano(0, N1, "participant_left", { atendida: Date.now() - 70_000 });
    await terminar(0, { resultado: "cumprido" }); await rodar();
    expect(discadas.length).toBe(2);
    const linhas = (await db.query("select origem, resultado, campanha_id, custo::float / 1000000 c from voz_chamadas where status = 'encerrada' order by origem")).rows;
    expect(linhas).toEqual([{ origem: "ia", resultado: "cumprido", campanha_id: id, c: 0.4 }, { origem: "redirecionamento", resultado: null, campanha_id: id, c: 0.4 }]);
    expect((await (await camp()).listarCampanhasIa(A))[0]).toMatchObject({ atendendo: 0, cumpridos: 1, custo: 800_000 });
  });
  test("redirecionamento: próximo número livre continua a lista; com todos ocupados, espera", async () => {
    await recarregar(20); await criarCamp({ simultaneas: 1, ...comNumeros([N1, N2], "proximo") }); await rodar();
    await humano(0, N1); await rodar();
    expect(discadas.length).toBe(2); // quem já foi redirecionado não ocupa a vaga
    await rodar(); expect(discadas.length).toBe(2);
    await humano(1, N2); await rodar();
    expect(discadas.length).toBe(2);
  });
  test("redirecionamento: pausar segura a lista mesmo com outro número livre", async () => {
    await recarregar(20); await criarCamp({ simultaneas: 1, ...comNumeros([N1, N2], "pausar") }); await rodar();
    await humano(0, N1); await rodar();
    expect(discadas.length).toBe(1);
  });
  test("redirecionamento: não passa de duas ligações da conta nem abre sala à toa", async () => {
    await recarregar(20); await criarCamp({ ...comNumeros([N1, N2], "proximo") }); await rodar();
    await humano(0, N1); await rodar();
    expect([discadas.length, criadas.length]).toEqual([2, 2]);
  });
  test("redirecionamento: ninguém atendeu não cobra e libera a lista; sem saldo, cai só o atendente", async () => {
    await recarregar(20); await criarCamp({ simultaneas: 1, ...comNumeros([N1], "pausar") }); await rodar();
    await humano(0, N1); await humano(0, N1, "participant_left");
    expect((await chamadas()).find((c) => c.identidade.startsWith("atendente-"))).toMatchObject({ status: "nao_atendida", custo: 0 });
    await db.exec("update voz_carteiras set saldo = reservado"); await humano(0, N2);
    expect([removidas, desligadas]).toEqual([[], [[discadas[0].room_name, `atendente-${N2.slice(1)}`]]]);
  });
  test("campanha: cada ligação usa o agente como ele está agora; se foi excluído, usa a cópia", async () => {
    await criarAgente(); await recarregar(20);
    const proposito = { ...PROPOSITO, id_assistente: AG, agente: { nome: "Luna", idioma: "es" } };
    await criarCamp({ simultaneas: 1, proposito });
    await db.exec("update whatsapp_ai_agents set knowledge = 'Limpeza custa R$ 200.', name = 'Bia'"); await (await agente()).salvarVozDoAgente(A, AG, KORE);
    await rodar();
    expect(JSON.parse(criadas[0].metadata)).toMatchObject({ conhecimento: "Limpeza custa R$ 200.", agente: "Bia", idioma: "es", velocidade: "devagar" });
    await terminar(0, { resultado: "cumprido" }); await db.exec("truncate whatsapp_ai_agents cascade"); await rodar();
    expect(JSON.parse(criadas[1].metadata)).toMatchObject({ conhecimento: "", agente: "Luna", idioma: "es", velocidade: "normal" });
  });
  test("campanha: se o agente não puder ser lido, ninguém é chamado nessa rodada", async () => {
    await criarAgente(); await recarregar(20); await criarCamp({ proposito: { ...PROPOSITO, id_assistente: AG } });
    await db.exec("alter table whatsapp_ai_agents rename to agentes_fora");
    try { await rodar(); expect([discadas, criadas]).toEqual([[], []]); } finally { await db.exec("alter table agentes_fora rename to whatsapp_ai_agents"); }
    await rodar(); expect(discadas.length).toBe(2);
  });
  test("campanha: das 21h às 8h não disca; pausada também não", async () => {
    await recarregar(20); const { id } = await criarCamp();
    await rodar(new Date("2026-12-29T00:00:00Z")); await rodar(new Date("2026-12-29T10:59:00Z"));
    expect((await (await camp()).mudarCampanhaIa(B, id, "pausada")).ok).toBe(false);
    expect((await (await camp()).mudarCampanhaIa(A, id, "pausada")).ok).toBe(true); await rodar();
    expect(discadas).toEqual([]);
    expect((await (await camp()).mudarCampanhaIa(A, id, "ativa")).ok).toBe(true); await rodar();
    expect(discadas.length).toBe(2);
  });
  const editar = async (id, o = {}, u = A) => (await camp()).editarCampanhaIa(u, { id, nome: "Nova", id_configuracao_sip: LA, proposito: PROPOSITO, simultaneas: 1, tentativas: 3, ...o }, "", TARDE);
  const adiar = (t) => db.query("update voz_campanha_contatos set proxima_em = $1", [t]);
  test("campanha: agendada espera a hora marcada e mostra o início", async () => {
    await recarregar(20); const inicio = new Date(Date.now() + 86_400_000).toISOString();
    const { id } = await criarCamp({ inicio }); await rodar();
    expect(discadas).toEqual([]);
    const c = await (await camp()).lerCampanhaIa(A, id);
    expect([new Date(c.inicio).toISOString(), c.comecou, new Date((await (await camp()).listarCampanhasIa(A))[0].inicio).toISOString()]).toEqual([inicio, false, inicio]);
    await adiar(new Date(Date.now() - 1000)); await rodar();
    expect([discadas.length, (await (await camp()).lerCampanhaIa(A, id)).comecou, (await (await camp()).listarCampanhasIa(A))[0].inicio]).toEqual([2, true, null]);
  });
  test("campanha: agora à noite liga na hora, mas a nova tentativa espera as 8h", async () => {
    const dia = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const NOITE = new Date(`${dia}T01:00:00Z`); // 22h em Brasília
    await recarregar(20); await criarCamp({ contatos: [contato(1)] }, A, NOITE);
    await rodar(NOITE); expect(discadas.length).toBe(1);
    await terminar(0, { atendeu: false }); await rodar(NOITE);
    await adiar(new Date(Date.now() - 1000)); await rodar(NOITE); await rodar(NOITE);
    expect([discadas.length, await contatosCamp()]).toEqual([1, ["P1 pendente 1"]]);
    expect(new Date((await db.query("select proxima_em from voz_campanha_contatos")).rows[0].proxima_em).toISOString()).toBe(`${dia}T11:00:00.000Z`);
  });
  test("campanha: editar uma agendada para agora liga na hora, com o texto novo", async () => {
    await recarregar(20); const { id } = await criarCamp({ inicio: new Date(Date.now() + 86_400_000).toISOString() });
    expect(await editar(id, { inicio: "agora", proposito: { ...PROPOSITO, objetivo: "Avisar [nome]." } })).toEqual({ ok: true });
    await rodar();
    expect([discadas.length, JSON.parse(criadas[0].metadata).objetivo, await contatosCamp()]).toEqual([1, "Avisar P1.", ["P1 chamando 1", "P2 pendente 0", "P3 pendente 0"]]);
    const c = await (await camp()).lerCampanhaIa(A, id);
    expect([c.nome, c.simultaneas, c.tentativas, c.id_configuracao_sip, c.proposito.objetivo]).toEqual(["Nova", 1, 3, LA, "Avisar [nome]."]);
    expect(c.contatos.map((x) => [x.nome, x.campos.dia])).toEqual([["P1", "dia 1"], ["P2", "dia 2"], ["P3", "dia 3"]]);
    expect((await editar(id, { inicio: "agora" })).erro).toContain("começou");
    expect((await editar(id, { nome: "Outra" })).ok).toBe(true);
    expect((await situacaoCamp()).status).toBe("ativa");
  });
  test("campanha: editar recusa outra conta, linha alheia, coluna que falta e campanha terminada", async () => {
    await recarregar(20); const { id } = await criarCamp();
    expect(await (await camp()).lerCampanhaIa(B, id)).toBeNull();
    expect((await editar(id, {}, B)).ok).toBe(false);
    expect((await editar(id, { id_configuracao_sip: LB })).ok).toBe(false);
    const r = await editar(id, { proposito: { ...PROPOSITO, objetivo: "Falar de [preço]." } });
    expect([r.ok, r.erro]).toEqual([false, expect.stringContaining("3 contato")]);
    await db.exec("update voz_campanhas set status = 'concluida'");
    expect((await editar(id)).erro).toContain("terminou");
    expect((await db.query("select nome from voz_campanhas")).rows[0].nome).toBe("Teste");
  });
  test("campanha: baixar as tentativas encerra quem já chegou no novo limite", async () => {
    await recarregar(20); const { id } = await criarCamp({ contatos: [contato(1), contato(2)] });
    await db.exec("update voz_campanha_contatos set tentativas = 1 where nome = 'P1'");
    expect((await editar(id, { tentativas: 1 })).ok).toBe(true);
    expect(await contatosCamp()).toEqual(["P1 nao_atendeu 1", "P2 pendente 0"]);
  });
  test("campanha: quem não atende é chamado de novo 2 horas depois, até o limite", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)] });
    await rodar(); await terminar(0, { atendeu: false }); await rodar();
    expect([discadas.length, await contatosCamp()]).toEqual([1, ["P1 pendente 1"]]);
    await db.exec("update voz_campanha_contatos set proxima_em = proxima_em - interval '2 hours 1 second'");
    await rodar(); await terminar(1, { resultado: "caixa_postal" }); await rodar();
    expect([discadas.length, await contatosCamp(), (await situacaoCamp()).status]).toEqual([2, ["P1 nao_atendeu 2"], "concluida"]);
  });
  test("campanha: sem saldo pausa com o motivo e não gasta tentativa", async () => {
    await recarregar(1); await criarCamp({ contatos: [contato(1)] });
    await db.exec("update voz_carteiras set saldo = 0"); await rodar();
    expect([await contatosCamp(), await situacaoCamp()]).toEqual([["P1 pendente 0"], { status: "pausada", motivo: expect.stringContaining("Saldo") }]);
  });
  test("campanha: atendente fora do ar não chama ninguém e tenta na próxima volta", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)] }); atendente = false; await rodar();
    expect([discadas, await contatosCamp(), (await situacaoCamp()).status, /atendente/i.test((await situacaoCamp()).motivo)]).toEqual([[], ["P1 pendente 0"], "ativa", true]);
    atendente = true; await rodar();
    expect([discadas.length, (await situacaoCamp()).motivo]).toEqual([1, null]);
  });
  test("campanha: operadora recusa conta como tentativa", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)] }); falhaDiscar = "ocupado"; await rodar();
    expect(await contatosCamp()).toEqual(["P1 pendente 1"]);
  });
  test("campanha: quem pediu para não ligar fica de fora sem ser chamado", async () => {
    await recarregar(20); await criarCamp({ contatos: [contato(1)] });
    await db.exec(`insert into voz_chamadas (user_id, sala, identidade, direcao, numero, preco_minuto, status, resultado) values ('${A}', 'antiga', 'x', 'saida', '5511999990001', 0, 'encerrada', 'nao_ligar')`);
    await rodar(); await rodar();
    expect([discadas, await contatosCamp(), (await situacaoCamp()).status]).toEqual([[], ["P1 nao_ligar 0"], "concluida"]);
  });
  test("campanha: rotina que parou antes de discar devolve o contato; duas rotinas não repetem", async () => {
    await recarregar(20); const { id } = await criarCamp({ contatos: [contato(1)] });
    await voz.chamarBanco("voz_campanha_tomar", { p_campanha: id }); await rodar();
    expect(discadas).toEqual([]);
    await db.exec("update voz_campanha_contatos set tomado_em = now() - interval '6 minutes'");
    await Promise.all([rodar(), rodar()]);
    expect([discadas.length, await contatosCamp()]).toEqual([1, ["P1 chamando 1"]]);
  });
  test("campanha: recusa linha de outra conta, lista sem ninguém válido e controle desligado", async () => {
    await recarregar(20);
    expect((await criarCamp({ id_configuracao_sip: LB })).ok).toBe(false);
    expect((await criarCamp({ contatos: [contato(1, { campos: {} })] })).ok).toBe(false);
    delete process.env.VOZ_ATIVA;
    expect((await criarCamp()).ok).toBe(false);
    expect((await db.query("select count(*)::int n from voz_campanhas")).rows[0].n).toBe(0);
  });
  test("aviso do LiveKit: assinatura, emissor e corpo alterado", async () => {
    const corpo = JSON.stringify({ event: "room_finished" });
    const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(corpo))).toString("base64");
    const jwt = (iss, seg, extra = { sha256 }) => new SignJWT(extra).setProtectedHeader({ alg: "HS256" }).setIssuer(iss).setExpirationTime("5m").sign(new TextEncoder().encode(seg));
    expect(await verificarAvisoLivekit(env, corpo, await jwt(env.apiKey, env.apiSecret))).toEqual({ event: "room_finished" });
    await expect(verificarAvisoLivekit(env, `${corpo} `, await jwt(env.apiKey, env.apiSecret))).rejects.toThrow();
    await expect(verificarAvisoLivekit(env, corpo, await jwt(env.apiKey, "outro-segredo-com-tamanho-suficiente"))).rejects.toThrow();
    await expect(verificarAvisoLivekit(env, corpo, await jwt("outra", env.apiSecret))).rejects.toThrow();
    await expect(verificarAvisoLivekit(env, corpo, await jwt(env.apiKey, env.apiSecret, {}))).rejects.toThrow();
    await expect(verificarAvisoLivekit(env, corpo, null)).rejects.toThrow();
  });
  test("pedido de número: cobra uma vez, devolve se recusado e apaga documentos", async () => {
    const id = crypto.randomUUID();
    const pedir = (u = A) => voz.chamarBanco("voz_pedir_numero", { p_id: id, p_user: u, p_tipo: "fixo", p_ddd: "11", p_mensal: 15 * REAL, p_dados: "x", p_documentos: JSON.stringify([{ tipo: "identidade", mime: "image/png", conteudo: "y" }]) });
    const docs = async () => Number((await db.query("select count(*) n from voz_documentos")).rows[0].n);
    expect(await pedir()).toBe("saldo"); await recarregar(20);
    expect([await pedir(), await pedir(), await pedir(B)]).toEqual(["ok", "ok", "invalido"]);
    expect([await carteira(), await docs()]).toEqual([[5, 0], 1]);
    expect(await voz.chamarBanco("voz_resolver_numero", { p_id: id })).toBe("recusado");
    expect(await voz.chamarBanco("voz_resolver_numero", { p_id: id })).toBe("recusado");
    expect([await carteira(), await docs()]).toEqual([[20, 0], 0]);
  });
  test("mensalidade: renova uma vez, suspende após 7 dias, reativa ao pagar e cancela após 30", async () => {
    const vencer = (dias) => db.exec(`update voz_numeros set pago_ate = now() - interval '${dias} days'`);
    const situacao = async () => (await db.query("select status from voz_numeros")).rows[0].status;
    const renovar = () => voz.chamarBanco("voz_renovar_numeros", {});
    await vencer(1); await renovar(); expect(await situacao()).toBe("ativo");
    await vencer(8); await renovar(); expect(await situacao()).toBe("suspenso");
    await recarregar(20); expect([await renovar(), await renovar()]).toEqual([1, 0]);
    expect([await situacao(), await carteira()]).toEqual(["ativo", [5, 0]]);
    await vencer(31); await renovar(); expect(await situacao()).toBe("cancelado");
  });
  test("só o servidor acessa, e o servidor consegue executar tudo", async () => {
    const abertas = await db.query("select proname from pg_proc where proname like 'voz_%' and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute') or not has_function_privilege('service_role', oid, 'execute'))");
    expect(abertas.rows).toEqual([]);
    for (const papel of ["anon", "authenticated"]) {
      await db.exec(`set role ${papel}`);
      await expect(db.query("select * from public.voz_carteiras")).rejects.toThrow();
      await expect(db.query(`select public.voz_lancar('${A}', 'recarga', 1000000, 'x', '')`)).rejects.toThrow();
      await db.exec("reset role");
    }
    await db.exec("grant usage on schema auth to service_role; grant select on assinaturas, configuracoes_sip to service_role; set role service_role");
    try {
      await recarregar(20); await ligar({ sala: "s1", identidade: "sip_x" });
      await aviso("participant_left", "s1", telefone({ atendida: Date.now() - 30_000 }));
      await voz.chamarBanco("voz_renovar_numeros", {});
      expect(await carteira()).toEqual([19.8, 0]);
    } finally { await db.exec("reset role"); }
  });

  describe("compra de número", () => {
    const N = "cccccccc-0000-4000-8000-000000000003";
    const pf = { pessoa: "pf", nome: "Pessoa de Teste", razaoSocial: "", documento: "52998224725", telefone: "11999998888", cep: "01001000", endereco: "Rua A", casa: "1", cidade: "São Paulo", uf: "SP" };
    const docs = async (tipos) => JSON.stringify(await Promise.all(tipos.map(async (tipo) => ({ tipo, mime: "image/png", conteudo: await encryptApiKey(`conteudo-${tipo}`) }))));
    const pedir = async (t = pf, tipos = ["identidade", "residencia"], escolhido = "+551131110002") => {
      await recarregar(50);
      expect(await voz.chamarBanco("voz_pedir_numero", { p_id: N, p_user: A, p_tipo: "fixo", p_ddd: "11", p_mensal: 29 * REAL, p_dados: await encryptApiKey(JSON.stringify(t)), p_documentos: await docs(tipos), p_escolhido: escolhido })).toBe("ok");
    };
    const n = async () => (await db.query(`select * from voz_numeros where id = '${N}'`)).rows[0];
    const andar = async () => { await db.exec("update voz_numeros set conferido_em = null"); return telnyx.processarNumeros(); };
    const sobrou = async () => Number((await db.query("select count(*) n from voz_documentos")).rows[0].n);
    const aprovar = () => { const p = tx.pedidos[0], numero = p.phone_numbers[0].phone_number; p.status = "success"; tx.numeros.push({ id: "tn1", phone_number: numero, connection_id: "c1" }); return numero; };

    test("do pedido ao número pronto para ligar", async () => {
      await pedir();
      expect(await telnyx.processarNumeros(N)).toBe(1);
      expect(await n()).toMatchObject({ status: "em_analise", pedido_id: "o1", requisitos_id: "g1", falha: null });
      expect([tx.pedidos[0].phone_numbers[0].phone_number, await sobrou()]).toEqual(["+551131110002", 0]);
      const valores = Object.fromEntries(tx.grupos.g1.regulatory_requirements.map((r) => [r.requirement_id, r.field_value]));
      expect(EXIGIDAS.map((k) => valores[k])).toEqual(["doc-residencia.png", "doc-not-applicable.pdf", "Contact: Pessoa de Teste | Business: N/A | Phone: +5511999998888", "doc-identidade.png", "52998224725", "end1"]);
      expect(tx.chamadas.find(([r, c]) => r === "POST /documents" && c.filename === "residencia.png")[1].file).toBe("conteudo-residencia");
      expect(tx.conexoes[0]).toMatchObject({ transport_protocol: "TCP", outbound: { outbound_voice_profile_id: "p1" } });
      expect(tx.fqdns).toEqual([{ connection_id: "c1", fqdn: "teste.sip.local", port: 5060, dns_record_type: "a" }]);
      await andar(); expect((await n()).status).toBe("em_analise");
      const numero = aprovar(); await andar();
      expect(await n()).toMatchObject({ status: "ativo", numero, operadora_id: "tn1" });
      expect(lk.OutboundTrunk).toEqual([{ sip_trunk_id: "ST_1", name: `omniasyn-saida-${N}`, address: "sip.telnyx.com", numbers: [numero], auth_username: tx.acesso.user_name, auth_password: tx.acesso.password, headers: { "X-Telnyx-Username": tx.acesso.user_name } }]);
      const linha = (await db.query("select * from configuracoes_sip where telefone_associado = $1", [numero])).rows;
      expect(linha.length).toBe(1);
      expect(linha[0]).toMatchObject({ user_id: A, livekit_trunk_id: "ST_1", sip_usuario: "painel-omniasyn", sip_senha: "" });
      expect(await carteira()).toEqual([21, 0]);
      expect((await db.query("select acesso_cifrado from voz_operadora")).rows[0].acesso_cifrado).not.toContain(tx.acesso.password);
      expect(await voz.autorizarLigacao(A, { linhaId: linha[0].id, destino: "+5511999998888", origem: "pc", sala: "s1", identidade: "sip_x" })).toMatchObject({ ok: true });
    });
    test("empresa manda cartão CNPJ e razão social", async () => {
      await pedir({ ...pf, pessoa: "pj", razaoSocial: "Empresa Teste", documento: "11222333000181" }, ["cartao_cnpj", "residencia"]);
      await telnyx.processarNumeros(N);
      const v = tx.grupos.g1.regulatory_requirements.map((r) => r.field_value);
      expect([v[1], v[2], v[3], v[4]]).toEqual(["doc-cartao_cnpj.png", "Contact: Pessoa de Teste | Business: Empresa Teste | Phone: +5511999998888", "doc-not-applicable.pdf", "N/A"]);
      expect(tx.chamadas.find(([r]) => r === "POST /addresses")[1]).toMatchObject({ business_name: "Empresa Teste", street_address: "Rua A, 1", country_code: "BR", validate_address: false });
    });
    test("queda logo após o envio não compra outro", async () => {
      await pedir(); tx.falhar["POST /number_orders"] = "depois";
      await telnyx.processarNumeros(N);
      expect(await n()).toMatchObject({ pedido_id: null, falha: "conexão caiu" });
      await andar(); expect([(await n()).pedido_id, tx.pedidos.length, chamou("POST /number_orders"), chamou("POST /documents")]).toEqual(["o1", 1, 1, 3]);
    });
    test("duas rotinas juntas não pegam o mesmo pedido", async () => {
      await pedir();
      expect((await Promise.all([telnyx.processarNumeros(), telnyx.processarNumeros()])).sort()).toEqual([0, 1]);
      expect(await telnyx.processarNumeros()).toBe(0);
      expect(tx.pedidos.length).toBe(1);
    });
    test("número escolhido já vendido: vai outro do mesmo DDD; sem estoque, espera e depois devolve", async () => {
      await pedir(); tx.livres = ["+552131110001"];
      await telnyx.processarNumeros(N);
      expect([(await n()).status, (await n()).falha, tx.pedidos.length]).toEqual(["em_analise", "Sem números no DDD 11.", 0]);
      expect((await telnyx.situacaoOperadora()).parados.map((p) => p.id)).toEqual([N]);
      tx.livres = ["+551131110009"]; await andar();
      expect([tx.pedidos[0].phone_numbers[0].phone_number, (await n()).escolhido, chamou("POST /requirement_groups")]).toEqual(["+551131110009", "+551131110009", 1]);
      tx.pedidos = []; await db.exec("update voz_numeros set pedido_id = null, criado_em = now() - interval '6 days'"); await andar();
      expect([(await n()).status, await carteira()]).toEqual(["recusado", [50, 0]]);
    });
    test("número caro não aparece nem é comprado", async () => {
      await pedir(); tx.custo = "40.00"; await telnyx.processarNumeros(N);
      expect([await telnyx.numerosDisponiveis("11"), tx.pedidos.length]).toEqual([[], 0]);
    });
    test("documento recusado: corrige sem pagar de novo", async () => {
      await pedir(); await telnyx.processarNumeros(N);
      Object.assign(tx.pedidos[0].phone_numbers[0], { requirements_status: "requirement-info-exception", regulatory_requirements: [{ requirement_id: EXIGIDAS[0], status: "declined" }, { requirement_id: EXIGIDAS[4], status: "approved" }] });
      await andar(); expect((await n()).status).toBe("em_analise"); // resposta antiga logo após o envio
      await db.exec("update voz_numeros set requisitos_em = now() - interval '1 hour'"); await andar();
      expect(await n()).toMatchObject({ status: "correcao", motivo: expect.stringContaining("recusou: comprovante de endereço (precisa mostrar") });
      const corrigir = async (u) => voz.chamarBanco("voz_corrigir_numero", { p_id: N, p_user: u, p_dados: await encryptApiKey(JSON.stringify(pf)), p_documentos: await docs(["identidade", "residencia"]) });
      expect([await corrigir(B), await corrigir(A), await corrigir(A)]).toEqual([false, true, false]);
      await telnyx.processarNumeros(N);
      expect(tx.chamadas.find(([r]) => r === "POST /sub_number_orders/s1/requirement_group")[1]).toEqual({ requirement_group_id: "g2" });
      expect([(await n()).status, await sobrou(), tx.pedidos.length, await carteira()]).toEqual(["em_analise", 0, 1, [21, 0]]);
      aprovar(); await andar(); expect((await n()).status).toBe("ativo");
    });
    test("o que não vale para o titular não é cobrado dele", async () => {
      await pedir(); await telnyx.processarNumeros(N); await db.exec("update voz_numeros set requisitos_em = now() - interval '1 hour'");
      const recusa = (ids) => Object.assign(tx.pedidos[0].phone_numbers[0], { requirements_status: "requirement-info-exception", regulatory_requirements: ids.map((requirement_id) => ({ requirement_id, status: "declined" })) });
      recusa([EXIGIDAS[1]]); await andar();
      expect(await n()).toMatchObject({ status: "em_analise", falha: expect.stringContaining("não se aplica a pessoa física (cartão CNPJ)") });
      recusa([EXIGIDAS[1], EXIGIDAS[5]]); await andar();
      const { status, motivo } = await n();
      expect(status).toBe("correcao"); expect(motivo).toContain("endereço (informe rua, número"); expect(motivo).not.toContain("CNPJ");
    });
    test("pedido negado pela operadora devolve o dinheiro uma vez", async () => {
      await pedir(); await telnyx.processarNumeros(N); tx.pedidos[0].status = "failure";
      await andar(); await andar();
      expect([(await n()).status, await carteira()]).toEqual(["recusado", [50, 0]]);
    });
    test("exigência nova da operadora para tudo antes de enviar dados", async () => {
      await pedir(); tx.exigidas = [...EXIGIDAS, "nova"]; await telnyx.processarNumeros(N);
      expect([(await n()).falha, chamou("POST /documents"), tx.pedidos.length]).toEqual(["A operadora mudou as exigências do Brasil: nova.", 0, 0]);
    });
    test("LiveKit fora do ar na ativação: tenta de novo sem duplicar nada", async () => {
      await pedir(); await telnyx.processarNumeros(N); aprovar(); falhaLivekit = true; await andar();
      expect([(await n()).status, lk.OutboundTrunk.length]).toEqual(["em_analise", 0]);
      falhaLivekit = false; await andar(); await andar();
      expect([(await n()).status, lk.OutboundTrunk.length, (await db.query("select 1 from configuracoes_sip where sip_usuario = 'painel-omniasyn'")).rows.length]).toEqual(["ativo", 1, 1]);
    });
    test("banco falha depois de criar o canal de saída: reaproveita o mesmo", async () => {
      await pedir(); await telnyx.processarNumeros(N); aprovar();
      await db.exec("alter table configuracoes_sip rename to fora"); await andar(); await db.exec("alter table fora rename to configuracoes_sip");
      expect([(await n()).status, lk.OutboundTrunk.length]).toEqual(["em_analise", 1]);
      await andar(); expect([(await n()).status, lk.OutboundTrunk.length]).toEqual(["ativo", 1]);
    });
    test("cancelar vale no fim do período e devolve só aquele número", async () => {
      await pedir(); await telnyx.processarNumeros(N); const numero = aprovar(); await andar();
      lk.InboundTrunk = [{ sip_trunk_id: "IN1", numbers: [numero] }, { sip_trunk_id: "IN2", numbers: ["+551130000001"] }];
      lk.DispatchRule = [{ sip_dispatch_rule_id: "R1", trunk_ids: ["IN1"] }, { sip_dispatch_rule_id: "R2", trunk_ids: ["IN2"] }];
      lk.OutboundTrunk.push({ sip_trunk_id: "OUTRO", name: "de outra conta", numbers: ["+551130000002"] });
      await db.exec(`update voz_numeros set cancelar = true where id = '${N}'`);
      await voz.chamarBanco("voz_renovar_numeros", {}); expect((await n()).status).toBe("ativo");
      await db.exec(`update voz_numeros set pago_ate = now() - interval '1 minute' where id = '${N}'`);
      await voz.chamarBanco("voz_renovar_numeros", {});
      expect([(await n()).status, await carteira()]).toEqual(["cancelado", [21, 0]]);
      await telnyx.processarNumeros();
      expect((await n()).liberado_em).not.toBeNull();
      expect([tx.numeros, lk.InboundTrunk.map((x) => x.sip_trunk_id), lk.DispatchRule.map((x) => x.sip_dispatch_rule_id), lk.OutboundTrunk.map((x) => x.sip_trunk_id)]).toEqual([[], ["IN2"], ["R2"], ["OUTRO"]]);
      expect((await db.query("select telefone_associado t from configuracoes_sip order by 1")).rows.map((l) => l.t)).toEqual(["+551130000001", "+551130000002"]);
      expect(await andar()).toBe(0);
    });
    test("saldo da operadora por hora e DDDs em estoque por dia", async () => {
      expect(await telnyx.dddsComEstoque()).toContain("85");
      tx.livres = ["+554131110001", "+551131110001"];
      await telnyx.conferirOperadora(); const total = tx.chamadas.length; await telnyx.conferirOperadora();
      expect([tx.chamadas.length, await telnyx.dddsComEstoque(), (await telnyx.situacaoOperadora()).saldo]).toEqual([total, ["11", "41"], 42.5]);
    });
    test("sem a chave ou com a venda desligada, nada sai para a operadora", async () => {
      await pedir();
      for (const k of ["TELNYX_API_KEY", "VOZ_NUMEROS_ATIVOS", "LIVEKIT_SIP_ENDPOINT", "VOZ_ATIVA"]) {
        const v = process.env[k]; delete process.env[k];
        expect(await telnyx.processarNumeros()).toBe(0); await telnyx.conferirOperadora();
        process.env[k] = v;
      }
      expect(tx.chamadas).toEqual([]);
    });
  });
});
