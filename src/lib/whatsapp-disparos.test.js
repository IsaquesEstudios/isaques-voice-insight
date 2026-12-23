import { afterAll, beforeEach, expect, mock, test } from "bun:test";

// Banco em memória com atualização condicional (a mesma garantia usada pela reserva no Postgres).
let tabelas, envios, resposta, erroNumero, seq, falhaInsercao;
const espera = globalThis.setTimeout, fetchReal = globalThis.fetch;
globalThis.setTimeout = (f, ms, ...a) => espera(f, ms === 350 ? 1 : ms, ...a);
afterAll(() => { globalThis.setTimeout = espera; globalThis.fetch = fetchReal; });

const db = { from: (t) => {
  const filtros = []; let acao = "ler", valor, um = false, contar = false, faixa = [0, 999], ordem = null;
  const f = (fn) => { filtros.push(fn); return q; };
  const q = {
    select: (_c, o) => { contar = !!o?.count; return q; },
    order: (c) => { ordem ??= c; return q; }, limit: (n) => { faixa = [0, Math.min(n, 1000) - 1]; return q; }, range: (a, b) => { faixa = [a, b]; return q; },
    eq: (c, v) => f((l) => l[c] === v), in: (c, v) => f((l) => v.includes(l[c])), lt: (c, v) => f((l) => l[c] != null && l[c] < v), lte: (c, v) => f((l) => l[c] != null && l[c] <= v),
    or: (s) => { const agora = s.match(/lte\."(.+?)"/)[1]; return f((l) => l.status === "enviando" || l.agendada_para == null || l.agendada_para <= agora); },
    update: (v) => { acao = "mudar"; valor = v; return q; }, insert: (v) => { acao = "criar"; valor = v; return q; }, delete: () => { acao = "apagar"; return q; },
    maybeSingle: () => { um = true; return q; },
    then: (ok, ruim) => new Promise((r) => espera(r, 1)).then(() => {
      const linhas = (tabelas[t] ??= []);
      if (t === "whatsapp_numeros" && erroNumero) return { data: null, error: { message: "fora do ar" } };
      if (acao === "criar") {
        if (falhaInsercao === t) return { data: null, error: { message: "recusado" } };
        const novas = [valor].flat().map((v) => ({ id: `n${++seq}`, updated_at: "2026-01-01", ...structuredClone(v) }));
        linhas.push(...novas); return { data: um ? novas[0] : novas, error: null };
      }
      let achadas = linhas.filter((l) => filtros.every((x) => x(l)));
      if (acao === "mudar") achadas.forEach((l) => Object.assign(l, valor));
      if (acao === "apagar") tabelas[t] = linhas.filter((l) => !achadas.includes(l));
      if (contar) return { count: achadas.length, error: null };
      if (ordem) achadas = achadas.toSorted((a, b) => (a[ordem] < b[ordem] ? -1 : a[ordem] > b[ordem] ? 1 : 0));
      const copia = structuredClone(acao === "ler" ? achadas.slice(faixa[0], faixa[1] + 1) : achadas);
      return { data: um ? (copia[0] ?? null) : copia, error: null };
    }).then(ok, ruim),
  };
  return q;
} };
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: db }));
mock.module("./acesso.server", () => ({ automacaoLiberada: async () => true }));
globalThis.fetch = async (u, o) => {
  if (!String(u).endsWith("/messages")) return Response.json({ data: [] });
  const para = JSON.parse(o.body).to; envios.push(para);
  await new Promise((r) => espera(r, 2));
  return resposta(para);
};
const { gravarContatos, processarCampanha, processarLembrete, processarPendentes, proximaData } = await import("./whatsapp-disparos.server");

const campanha = (id, extra = {}) => ({ id, user_id: "u", nome: "c", phone_number_id: "p", template_name: "t", template_lang: "pt_BR", componentes: {}, status: "enviando", agendada_para: null, enviados: 0, falhas: 0, total: 0, updated_at: "2026-01-01", ...extra });
const contatos = (id, n) => Array.from({ length: n }, (_, i) => ({ id: `${id}-${String(i).padStart(5, "0")}`, campanha_id: id, user_id: "u", nome: null, telefone: `${id}${i}`, variaveis: [], status: "pendente", created_at: String(i).padStart(5, "0") }));
const lembrete = (extra = {}) => ({ id: "l", user_id: "u", nome: "Ana", telefone: "55", phone_number_id: "p", template_name: "t", template_lang: "pt_BR", componentes: { recorrencia: "unico" }, variaveis: [], status: "agendado", agendado_para: "2026-01-31T12:00:00.000Z", updated_at: "2026-01-01", ...extra });
const c = (id) => tabelas.whatsapp_campanhas.find((x) => x.id === id);

beforeEach(() => {
  envios = []; erroNumero = false; seq = 0; falhaInsercao = null;
  resposta = () => Response.json({ messages: [{ id: `m${envios.length}` }] });
  tabelas = { whatsapp_numeros: [{ phone_number_id: "p", user_id: "u", waba_id: "w" }], whatsapp_accounts: [{ user_id: "u", waba_id: "w", access_token: "t" }], whatsapp_campanhas: [], whatsapp_campanha_contatos: [], whatsapp_lembretes: [] };
});

test("rodadas simultâneas nunca mandam duas vezes para a mesma pessoa e os totais fecham", async () => {
  tabelas.whatsapp_campanhas = [campanha("a", { total: 120 })]; tabelas.whatsapp_campanha_contatos = contatos("a", 120);
  while (c("a").status !== "concluida") await Promise.all([processarCampanha("a"), processarPendentes(), processarCampanha("a")]);
  expect([envios.length, new Set(envios).size]).toEqual([120, 120]);
  expect([c("a").enviados, c("a").falhas]).toEqual([120, 0]);
});

test("campanha futura não segura a vencida, e concluída não reabre", async () => {
  tabelas.whatsapp_campanhas = [...Array.from({ length: 12 }, (_, i) => campanha(`f${i}`, { status: "agendada", agendada_para: "2999-01-01" })), campanha("v", { status: "agendada", agendada_para: "2020-01-01", updated_at: "2026-02-01" }), campanha("ok", { status: "concluida" }), campanha("prep", { status: "preparando" })];
  tabelas.whatsapp_campanha_contatos = [...contatos("v", 1), ...contatos("f0", 1), ...contatos("prep", 1)];
  await processarPendentes(); await processarCampanha("ok"); await processarCampanha("prep");
  expect(envios).toEqual(["v0"]);
  expect([c("v").status, c("ok").status, c("prep").status]).toEqual(["concluida", "concluida", "preparando"]);
});

test("repetição leva a lista inteira, mesmo acima de 1.000, e é criada uma vez só", async () => {
  tabelas.whatsapp_campanhas = [campanha("r", { componentes: { repetirDias: 7 } })];
  tabelas.whatsapp_campanha_contatos = contatos("r", 1203).map((x, i) => (i < 1200 ? { ...x, status: "enviado" } : x));
  await Promise.all([processarCampanha("r"), processarCampanha("r")]);
  await processarCampanha("r");
  const novas = tabelas.whatsapp_campanhas.filter((x) => x.id !== "r");
  expect(novas.map((x) => [x.status, x.total])).toEqual([["agendada", 1203]]);
  expect(tabelas.whatsapp_campanha_contatos.filter((x) => x.campanha_id === novas[0].id && x.status === "pendente").length).toBe(1203);
});

test("queda no meio do envio vira falha visível, sem repetir; recusa e rede fora não derrubam a rodada", async () => {
  tabelas.whatsapp_campanhas = [campanha("q")];
  tabelas.whatsapp_campanha_contatos = contatos("q", 3); Object.assign(tabelas.whatsapp_campanha_contatos[0], { status: "enviando", enviado_em: "2026-01-01T00:00:00.000Z" });
  resposta = (para) => { if (para === "q1") throw new Error("rede"); return Response.json({ error: { message: "recusado", code: 1 } }, { status: 400 }); };
  await processarCampanha("q");
  expect(envios).toEqual(["q1", "q2"]);
  expect([c("q").status, c("q").falhas]).toEqual(["concluida", 3]);
});

test("banco fora do ar por um instante não encerra campanha nem lembrete; número removido encerra", async () => {
  tabelas.whatsapp_campanhas = [campanha("t")]; tabelas.whatsapp_campanha_contatos = contatos("t", 1); tabelas.whatsapp_lembretes = [lembrete()];
  erroNumero = true; await processarPendentes();
  expect([c("t").status, tabelas.whatsapp_lembretes[0].status, envios.length]).toEqual(["enviando", "agendado", 0]);
  erroNumero = false; tabelas.whatsapp_numeros = []; await processarPendentes();
  expect([c("t").status, tabelas.whatsapp_lembretes[0].status]).toEqual(["falhou", "falhou"]);
});

test("lista que não grava por inteiro não deixa campanha pela metade", async () => {
  tabelas.whatsapp_campanhas = [campanha("g", { status: "preparando" })]; falhaInsercao = "whatsapp_campanha_contatos";
  await expect(gravarContatos("g", "u", [{ nome: null, telefone: "1", variaveis: [] }], "enviando")).rejects.toThrow("contatos");
  expect(tabelas.whatsapp_campanhas).toEqual([]);
});

test("lembrete sai uma vez; recorrente continua mesmo após falha; interrompido não repete", async () => {
  tabelas.whatsapp_lembretes = [lembrete()];
  await Promise.all([processarLembrete("l"), processarLembrete("l")]);
  expect([envios.length, tabelas.whatsapp_lembretes[0].status]).toEqual([1, "enviado"]);
  tabelas.whatsapp_lembretes = [lembrete({ componentes: { recorrencia: "mensal" } })];
  resposta = () => Response.json({ error: { message: "x" } }, { status: 400 });
  await processarLembrete("l");
  const l = tabelas.whatsapp_lembretes[0];
  expect([l.status, l.erro, l.componentes.diaMes, l.agendado_para > new Date().toISOString()]).toEqual(["agendado", "x", 31, true]);
  tabelas.whatsapp_lembretes = [lembrete({ status: "enviando" })]; envios = [];
  await processarPendentes();
  expect([envios.length, tabelas.whatsapp_lembretes[0].status]).toEqual([0, "falhou"]);
});

test("lembrete mensal do dia 31 usa o último dia do mês e volta ao 31", () => {
  const antes = Date.parse("2026-01-31T12:00:00Z");
  const fev = proximaData("2026-01-31T12:00:00.000Z", "mensal", 31, antes);
  expect(fev).toBe("2026-02-28T12:00:00.000Z");
  expect(proximaData(fev, "mensal", 31, Date.parse(fev))).toBe("2026-03-31T12:00:00.000Z");
  // 22h em Brasília já é outro dia em UTC: o dia escolhido é o de Brasília.
  expect(proximaData("2026-02-01T01:00:00.000Z", "mensal", undefined, antes)).toBe("2026-03-01T01:00:00.000Z");
  expect(proximaData("2026-01-31T12:00:00.000Z", "diario", undefined, antes)).toBe("2026-02-01T12:00:00.000Z");
});

test("duas rodadas terminando juntas criam uma única repetição", async () => {
  tabelas.whatsapp_campanhas = [campanha("j", { componentes: { repetirDias: 1 } })];
  tabelas.whatsapp_campanha_contatos = contatos("j", 2).map((x) => ({ ...x, status: "enviado" }));
  await Promise.all([processarCampanha("j"), processarCampanha("j"), processarCampanha("j")]);
  expect(tabelas.whatsapp_campanhas.filter((x) => x.id !== "j").length).toBe(1);
});
