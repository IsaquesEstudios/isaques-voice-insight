// Resumo semanal, preferências e backup sobre um Postgres real em memória, com o SQL de docs/migrations.
// Precisa do pacote @electric-sql/pglite (fora do projeto): PGLITE=/caminho/pglite/dist/index.js bun test src/lib/emails-backup.test.js
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { rotuloSemana, semanaPassada } from "./semana";

test("semana fechada de segunda a segunda, no horário de Brasília", () => {
  const s = semanaPassada(new Date("2026-12-21T12:00:00Z")); // segunda, 9h
  expect(s).toEqual({ semana: "2026-12-14", inicio: "2026-12-14T03:00:00.000Z", fim: "2026-12-21T03:00:00.000Z", horaDoResumo: true });
  expect(semanaPassada(new Date("2026-12-21T02:59:00Z")).semana).toBe("2026-12-07"); // domingo, 23h59
  expect(semanaPassada(new Date("2026-12-21T10:59:00Z")).horaDoResumo).toBe(false); // 7h59
  expect(semanaPassada(new Date("2026-12-22T12:00:00Z")).horaDoResumo).toBe(false); // terça
  expect(rotuloSemana("2026-12-28")).toBe("28/12 a 03/01");
});

const pg = await import(process.env.PGLITE || "@electric-sql/pglite").catch(() => null);
const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002", C1 = "cccccccc-0000-4000-8000-000000000003";
let db, emails, falhaEmail, liberada;
const campo = (v) => (v && typeof v === "object" ? JSON.stringify(v) : v);
const chatDb = {
  auth: { admin: { getUserById: async (id) => ({ data: { user: { email: `${id[0]}@teste.local` } } }) } },
  rpc: async (f, args) => {
    const ks = Object.keys(args);
    const r = await db.query(`select to_jsonb(public.${f}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")})) as v`, Object.values(args));
    return { data: r.rows[0]?.v ?? null, error: null };
  },
  from: (t) => {
    let acao = "ler", valor, um = false, contar = false, cols = "*", fim = ""; const onde = [], ps = [], ordem = [];
    const p = (v) => `$${ps.push(campo(v))}`;
    const f = (c, op) => (v) => { onde.push(`${c} ${op} ${p(v)}`); return q; };
    const q = {
      select: (c, o) => { cols = c; contar = !!o?.count; return q; }, order: (c, o) => { ordem.push(`${c} ${o?.ascending === false ? "desc" : "asc"}`); return q; },
      limit: (n) => { fim = ` limit ${n}`; return q; }, range: (a, b) => { fim = ` limit ${b - a + 1} offset ${a}`; return q; },
      eq: (c, v) => f(c, "=")(v), gte: (c, v) => f(c, ">=")(v), lt: (c, v) => f(c, "<")(v), in: (c, v) => { onde.push(`${c}::text = any(${`$${ps.push(v)}`})`); return q; },
      update: (v) => { acao = "mudar"; valor = v; return q; }, upsert: (v) => { acao = "gravar"; valor = v; return q; }, maybeSingle: () => { um = true; return q; },
      then: (ok, ruim) => (async () => {
        const w = onde.length ? ` where ${onde.join(" and ")}` : "";
        if (acao === "mudar") { await db.query(`update public.${t} set ${Object.entries(valor).map(([k, v]) => `${k} = ${p(v)}`).join(", ")}${w}`, ps); return { error: null }; }
        if (acao === "gravar") { const ks = Object.keys(valor); await db.query(`insert into public.${t} (${ks}) values (${ks.map((k) => p(valor[k]))}) on conflict (user_id) do update set ${ks.map((k) => `${k} = excluded.${k}`)}`, ps); return { error: null }; }
        if (contar) return { count: Number((await db.query(`select count(*) n from public.${t}${w}`, ps)).rows[0].n), error: null };
        // A API do Supabase devolve colunas date como "AAAA-MM-DD".
        const r = JSON.parse(JSON.stringify((await db.query(`select ${cols.replace(/\bsemana\b/, "semana::text as semana")} from public.${t}${w}${ordem.length ? ` order by ${ordem}` : ""}${fim}`, ps)).rows));
        return { data: um ? r[0] ?? null : r, error: null };
      })().then(ok, ruim),
    };
    return q;
  },
};
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb }));
mock.module("./acesso.server", () => ({ automacaoLiberada: async () => liberada }));
mock.module("./email-templates/send-email", () => ({ sendTemplateEmail: async (modelo, para, o) => { if (falhaEmail) throw new Error("fora"); emails.push({ modelo, para, ...o }); return { sent: true }; } }));
const { avisarReuniaoMarcada, enviarResumosSemanais, gravarPreferencias } = await import("./emails-conta.server");
const { gerarBackupsSemanais, lerBackup, listarBackups, montarPlanilha } = await import("./backup-mensagens.server");
const SEG = new Date("2026-12-21T12:00:00Z");

describe.skipIf(!pg)("banco", () => {
  beforeAll(async () => {
    db = new pg.PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
      create table profiles (id uuid, email text); create table leads (user_id uuid, created_at timestamptz); create table reunioes_clientes (user_id uuid, created_at timestamptz);
      create table whatsapp_ai_runs (user_id uuid, status text, created_at timestamptz, prompt_tokens int, output_tokens int, cached_tokens int, total_tokens int);
      create table whatsapp_conversas (id uuid primary key, user_id uuid, contato_nome text, contato_wa_id text, ultima_em timestamptz, nao_lidas int);
      create table whatsapp_mensagens (id uuid primary key default gen_random_uuid(), user_id uuid, conversa_id uuid, criado_em timestamptz, direcao text, tipo text, texto text, media_nome text);`);
    const sql = readFileSync(`${import.meta.dir}/../../docs/migrations/20261224_painel_emails_backup.sql`, "utf8");
    await db.exec(sql); await db.exec(sql);
  });
  beforeEach(async () => {
    emails = []; falhaEmail = false; liberada = true;
    await db.exec(`truncate auth.users cascade; truncate profiles, leads, reunioes_clientes, whatsapp_ai_runs, whatsapp_conversas, whatsapp_mensagens;
      insert into auth.users values ('${A}'), ('${B}'); insert into profiles values ('${A}', 'dono@teste.local');
      insert into whatsapp_conversas values ('${C1}', '${A}', 'Maria', '5511', '2026-12-16', 3);
      insert into whatsapp_mensagens (user_id, conversa_id, criado_em, direcao, tipo, texto) select '${A}', '${C1}', '2026-12-15T12:00:00Z'::timestamptz + n * interval '1 second', case when n % 2 = 0 then 'entrada' else 'saida' end, 'text', 'msg ' || n from generate_series(1, 2500) n;
      insert into whatsapp_mensagens (user_id, conversa_id, criado_em, direcao, tipo, texto) values ('${A}', '${C1}', '2026-12-21T03:00:00Z', 'entrada', 'text', 'semana seguinte');
      insert into leads values ('${A}', '2026-12-15'); insert into whatsapp_ai_runs values ('${A}', 'completed', '2026-12-15', 1, 2, 3, 6);`);
  });

  test("totais passam de 1.000 e não misturam contas", async () => {
    const t = (await chatDb.rpc("painel_whatsapp", { p_user_id: A, p_desde: "2026-12-14T03:00:00Z" })).data;
    expect([t.mensagens, t.recebidas, t.conversas, t.nao_lidas, t.por_dia["2026-12-15"]]).toEqual([2501, 1251, 1, 3, 2500]);
    expect((await chatDb.rpc("painel_whatsapp", { p_user_id: B, p_desde: "2026-12-14T03:00:00Z" })).data).toMatchObject({ mensagens: 0, por_dia: {} });
    expect((await chatDb.rpc("painel_tokens_ia", { p_user_id: A, p_desde: "2026-12-01T00:00:00Z" })).data).toMatchObject({ total: 6, respostas: 1 });
    const s = (await db.query("select * from ultimas_saidas_whatsapp($1, $2)", [A, [C1]])).rows;
    expect(s.map((x) => x.criado_em.toISOString())).toEqual(["2026-12-15T12:41:39.000Z"]);
  });

  test("resumo sai uma vez, só na segunda de manhã, com os números certos", async () => {
    expect(await enviarResumosSemanais(new Date("2026-12-22T12:00:00Z"))).toBe(0);
    await Promise.all([enviarResumosSemanais(SEG), enviarResumosSemanais(SEG)]); await enviarResumosSemanais(SEG);
    expect(emails.map((e) => [e.modelo, e.para, e.templateData])).toEqual([["resumo-semanal", "dono@teste.local", { periodo: "14/12 a 20/12", recebidas: 1250, enviadas: 1250, respostasIa: 1, leads: 1, reunioes: 0 }]]);
  });

  test("desligado ou sem assinatura não recebe; falha tenta de novo depois, no máximo 3 vezes", async () => {
    await gravarPreferencias(A, { reuniao: false, metricas: false }); await enviarResumosSemanais(SEG);
    await db.exec("truncate email_preferencias"); liberada = false; await enviarResumosSemanais(SEG);
    expect(emails).toEqual([]);
    await db.exec("truncate metricas_envios"); liberada = true; falhaEmail = true;
    for (let i = 0; i < 5; i++) { await enviarResumosSemanais(SEG); await db.exec("update metricas_envios set atualizado_em = now() - interval '11 minutes'"); }
    expect((await db.query("select status, tentativas from metricas_envios")).rows).toEqual([{ status: "falhou", tentativas: 3 }]);
  });

  test("reunião marcada avisa o dono e respeita o botão", async () => {
    const r = { userId: A, inicio: new Date("2027-01-15T17:00:00Z"), nome: "Maria", canal: "WhatsApp", contato: "+55", telefone: "11", email: "m@x.com", agente: "Ana", confirmar: false };
    expect(await avisarReuniaoMarcada(r)).toBe(true);
    await gravarPreferencias(A, { reuniao: false, metricas: true });
    expect(await avisarReuniaoMarcada(r)).toBe(false);
    expect(emails.map((e) => [e.modelo, e.para])).toEqual([["reuniao-marcada", "dono@teste.local"]]);
  });

  test("backup guarda a semana inteira uma vez, por 12 semanas, e só o dono lê", async () => {
    await db.exec(`insert into whatsapp_backups (user_id, semana, status) values ('${A}', '2026-09-21', 'pronto'), ('${A}', '2026-09-28', 'pronto')`);
    await Promise.all([gerarBackupsSemanais(SEG), gerarBackupsSemanais(SEG)]);
    const lista = await listarBackups(A);
    expect(lista.map((b) => [b.semana, b.mensagens])).toEqual([["2026-12-14", 2500], ["2026-09-28", 0]]);
    const csv = gunzipSync(Buffer.from((await lerBackup(A, lista[0].id)).conteudo, "base64")).toString();
    expect(csv.trim().split("\r\n").length).toBe(2501);
    expect(csv).toContain('"Maria";"5511";"Enviada";"text";"msg 1"');
    expect(csv).not.toContain("semana seguinte");
    await expect(lerBackup(B, lista[0].id)).rejects.toThrow("não encontrado");
  });

  test("reservas funcionam com a permissão real do servidor, que não lê auth.users", async () => {
    const args = "('2026-12-14', '2026-12-14T03:00Z', '2026-12-21T03:00Z')";
    await db.exec("set role service_role");
    try {
      await expect(db.query("select * from auth.users")).rejects.toThrow("permission denied");
      expect((await db.query(`select metricas_reservar${args} m, backup_reservar${args} b`)).rows).toEqual([{ m: A, b: A }]);
    } finally { await db.exec("reset role"); }
  });

  test("ninguém além do servidor acessa tabelas e funções", async () => {
    const r = await db.query(`select has_table_privilege('authenticated', 'whatsapp_backups', 'select') a, has_function_privilege('anon', 'painel_whatsapp(uuid, timestamptz, timestamptz)', 'execute') b, has_function_privilege('service_role', 'backup_reservar(date, timestamptz, timestamptz)', 'execute') c`);
    expect(r.rows[0]).toEqual({ a: false, b: false, c: true });
  });
});

test("texto com cara de fórmula não é executado na planilha", () => {
  const csv = montarPlanilha([{ id: "1", conversa_id: "x", criado_em: "2026-12-15T12:00:00Z", direcao: "entrada", tipo: "text", texto: '=1+1 "oi"', media_nome: null }], new Map());
  expect(csv).toContain(`"'=1+1 ""oi"""`);
});
