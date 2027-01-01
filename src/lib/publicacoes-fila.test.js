// Fila completa sobre um Postgres real em memória, com o SQL de docs/migrations. Meta e armazenamento são simulados.
// Precisa do pacote @electric-sql/pglite (fora do projeto): PGLITE=/caminho/pglite/dist/index.js bun test src/lib/publicacoes-fila.test.js
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";

const pg = await import(process.env.PGLITE || "@electric-sql/pglite").catch(() => null);
const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002", C = "cccccccc-0000-4000-8000-000000000003";
let db, meta, guardados, emails, semAcesso, falhaStorage, contexto;

const nome = (c) => `"${c.trim()}"`;
const valor = (v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v);
const texto = (r) => JSON.parse(JSON.stringify(r));
const chatDb = {
  auth: { admin: { getUserById: async (id) => ({ data: { user: { email: `${id.slice(0, 1)}@teste.local` } } }) } },
  rpc: async (f, args) => {
    const ks = Object.keys(args);
    const vs = ks.map((k) => (["p_midias", "p_destinos"].includes(k) ? JSON.stringify(args[k]) : args[k]));
    try {
      const r = await db.query(`select * from public.${f}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, vs);
      const linhas = texto(r.rows);
      if (f === "publicacao_criar") return { data: linhas[0][f], error: null };
      return { data: f === "publicacao_arquivos_para_excluir" ? linhas.map((l) => l[f]) : linhas, error: null };
    } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
  },
  from: (t) => {
    let acao = "select", dados, campos = "*", ordem = "", limite = "", contar = false, devolve = false;
    const params = [], onde = [];
    const p = (v) => { params.push(valor(v)); return `$${params.length}`; };
    const executar = async () => {
      let sql;
      const junta = campos.includes("publicacoes(midias)");
      const cols = junta ? "t.*, (select jsonb_build_object('midias', c.midias) from public.publicacoes c where c.id = t.publicacao_id) publicacoes" : campos === "*" ? "*" : campos.split(",").map(nome).join(",");
      const w = () => (onde.length ? ` where ${onde.map((f) => f()).join(" and ")}` : "");
      if (acao === "select") sql = contar ? `select count(*)::int n from public.${t} t${w()}` : `select ${cols} from public.${t} t${w()}${ordem}${limite}`;
      if (acao === "update") sql = `update public.${t} t set ${Object.entries(dados).map(([k, v]) => `${nome(k)} = ${p(v)}`).join(", ")}${w()} returning *`;
      if (acao === "delete") sql = `delete from public.${t} t${w()} returning *`;
      if (acao === "insert") sql = `insert into public.${t} (${Object.keys(dados).map(nome).join(",")}) values (${Object.values(dados).map(p).join(",")}) returning *`;
      try {
        const r = texto((await db.query(sql, params)).rows);
        return contar ? { count: r[0].n, data: null, error: null } : { data: acao === "select" || devolve ? r : null, error: null };
      } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
    };
    const q = {
      select: (c = "*", o) => { if (acao === "select") { campos = c; contar = Boolean(o?.head); } devolve = true; return q; },
      insert: (v) => { acao = "insert"; dados = v; return q; }, update: (v) => { acao = "update"; dados = v; return q; }, delete: () => { acao = "delete"; return q; },
      eq: (c, v) => { onde.push(() => `t.${nome(c)} = ${p(v)}`); return q; }, in: (c, v) => { onde.push(() => `t.${nome(c)} = any(${p(v)})`); return q; },
      is: (c, v) => { onde.push(() => `t.${nome(c)} is ${v}`); return q; },
      order: (c, o) => { ordem += `${ordem ? "," : " order by"} t.${nome(c)} ${o?.ascending === false ? "desc" : "asc"}`; return q; }, limit: (n) => { limite = ` limit ${n}`; return q; },
      maybeSingle: async () => { const r = await executar(); return { ...r, data: r.data?.[0] ?? null }; },
      then: (ok, erro) => executar().then(ok, erro),
    };
    return q;
  },
};
const supabaseAdmin = { storage: { from: () => ({
  createSignedUrl: async (c) => (guardados.has(c) ? { data: { signedUrl: `https://arquivos.test/${c}` } } : { data: null, error: { message: "não existe" } }),
  createSignedUploadUrl: async (c) => { guardados.set(c, 1000); return { data: { token: "t" } }; },
  list: async (pasta, { search }) => ({ data: [...guardados].filter(([c]) => c === `${pasta}/${search}`).map(([c, size]) => ({ name: c.split("/").pop(), metadata: { size } })) }),
  remove: async (cs) => { if (falhaStorage) return { error: { message: "fora do ar" } }; cs.forEach((c) => guardados.delete(c)); return { error: null }; },
}) } };

if (pg) {
  mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb }));
  mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin }));
  mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
  mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
  mock.module("./acesso.server", () => ({ automacaoLiberada: async (u) => !semAcesso.has(u) }));
  mock.module("@/lib/whatsapp-ai.server", () => ({ decryptApiKey: async (t) => t, encryptApiKey: async (t) => t }));
  mock.module("./email-templates/send-email", () => ({ sendTemplateEmail: async (...a) => { emails.push(a); return { sent: true }; } }));
  mock.module("@tanstack/react-start", () => ({
    createMiddleware: () => { const m = { middleware: () => m, server: (f) => ({ verificar: f }) }; return m; },
    createServerFn: () => {
      let validar = (d) => d, regras = [];
      const c = { middleware: (m) => { regras = m; return c; }, inputValidator: (f) => { validar = f; return c; }, handler: (f) => async (a = {}) => {
        for (const r of regras) if (r.verificar) await r.verificar({ context: contexto, next: () => null });
        return f({ data: validar(a.data), context: contexto });
      } };
      return c;
    },
  }));
}

const suite = pg ? describe : describe.skip;
const originalFetch = globalThis.fetch;
let fila, api, google;
const CANAL = `UC${"a".repeat(22)}`;
/** YouTube, Google Meu Negócio e a leitura por faixa dos arquivos guardados. */
async function googleSimulado(url, init = {}) {
  const u = new URL(url), cab = new Headers(init.headers), falha = () => google.falhas.shift();
  if (u.host === "arquivos.test" && cab.has("range")) {
    const total = guardados.get(u.pathname.slice(1)), [, de, ate] = /bytes=(\d+)-(\d+)/.exec(cab.get("range")), fim = Math.min(Number(ate), total - 1);
    return new Response(new Uint8Array(fim - de + 1), { status: 206, headers: { "Content-Range": `bytes ${de}-${fim}/${total}` } });
  }
  if (u.pathname === "/upload/youtube/v3/videos" && init.method === "POST") {
    google.aberturas++;
    if (google.recusa) return Response.json(google.recusa, { status: 403 });
    const id = `s${google.aberturas}`; google.sessoes[id] = { recebidos: 0, total: Number(cab.get("x-upload-content-length")), corpo: JSON.parse(init.body) };
    return new Response(null, { headers: { Location: `https://www.googleapis.com/sessao/${id}` } });
  }
  if (u.pathname.startsWith("/sessao/")) {
    const s = google.sessoes[u.pathname.split("/")[2]];
    if (!s || s.vencida) return new Response(null, { status: 404 });
    const faixa = /bytes (\d+)-(\d+)\//.exec(cab.get("content-range"));
    const responder = () => (s.video ? Response.json({ id: s.video }, { status: 201 }) : new Response(null, { status: 308, headers: s.recebidos ? { Range: `bytes=0-${s.recebidos - 1}` } : {} }));
    if (!faixa) return responder();
    const f = falha();
    if (f === "caiu-antes") throw new Error("rede");
    if (Number(faixa[1]) !== s.recebidos || init.body.length !== faixa[2] - faixa[1] + 1) throw new Error("parte errada");
    s.recebidos = Number(faixa[2]) + 1;
    if (s.recebidos === s.total) { s.video = `video${google.videos.length + 1}`; google.videos.push(s.corpo); }
    if (f === "caiu-depois") throw new Error("rede");
    if (f === "caiu-e-venceu") { s.vencida = true; throw new Error("rede"); }
    return responder();
  }
  if (u.host === "oauth2.googleapis.com") return google.semAutorizacao ? Response.json({ error: "invalid_grant" }, { status: 400 }) : Response.json({ access_token: "t", expires_in: 3600 });
  if (u.host === "mybusiness.googleapis.com") {
    if (init.method === "POST") {
      const f = falha();
      if (f === "caiu-antes") throw new Error("rede");
      if (f === "espere") return Response.json({ error: { status: "RESOURCE_EXHAUSTED" } }, { status: 429 });
      if (f === "recusa") return Response.json({ error: { message: "foto pequena" } }, { status: 400 });
      const p = { name: `accounts/5/locations/777/localPosts/${google.posts.length + 1}`, createTime: new Date().toISOString(), ...JSON.parse(init.body) }; google.posts.push(p);
      if (f === "caiu-depois") throw new Error("rede");
      return Response.json({ ...p, state: google.estado });
    }
    if (u.pathname.endsWith("/localPosts")) return Response.json({ localPosts: google.posts.map((p) => ({ ...p, state: google.estado })) });
    return Response.json({ ...google.posts.find((p) => u.pathname.endsWith(p.name)), state: google.estado, searchUrl: "https://g.test/p" });
  }
  return null;
}
const um = async (sql, ps) => texto((await db.query(sql, ps)).rows)[0];
const todos = async (sql, ps) => texto((await db.query(sql, ps)).rows);
const destinos = () => todos("select * from publicacao_destinos order by conta_id, agendado_para");
const daqui = (min) => new Date(Date.now() + min * 60_000).toISOString();
/** Adianta o relógio: tudo o que está marcado fica `min` minutos mais perto. */
const passar = async (min) => {
  await db.query(`alter table publicacao_destinos disable trigger user`);
  await db.query(`update publicacao_destinos set agendado_para = agendado_para - $1::interval, proxima_em = proxima_em - $1::interval, publicando_em = publicando_em - $1::interval, preparado_em = preparado_em - $1::interval, atualizado_em = atualizado_em - $1::interval, reservado_ate = reservado_ate - $1::interval`, [`${min} minutes`]);
  await db.query(`alter table publicacao_destinos enable trigger user`);
  await db.query(`update publicacao_arquivos set proxima_em = proxima_em - $1::interval, criado_em = criado_em - $1::interval`, [`${min} minutes`]);
};
const rodada = () => fila.processarPublicacoes();
const subir = async (tipo = "IMAGE") => (await api.prepararArquivoPostagem({ data: { nome: tipo === "IMAGE" ? "a.jpg" : "a.mp4", tipo } })).caminho;
const foto = async () => [{ tipo: "IMAGE", caminho: await subir() }];
const destino = (contaId, extra = {}) => ({ rede: "instagram", contaId, tipo: "FOTO", legenda: `para ${contaId}`, opcoes: {}, agendadoPara: null, ...extra });
const salvar = async (ds, midias) => api.salvarPublicacaoRedes({ data: { midias: midias ?? await foto(), destinos: ds } });
const saiu = (conta) => meta.publicadas.filter((x) => x.conta === conta).length;

suite("fila de publicações por conta", () => {
  beforeAll(async () => {
    db = new pg.PGlite();
    await db.exec(`create schema auth; create table auth.users (id uuid primary key); create role anon; create role authenticated; create role service_role;
      create table instagram_conexoes (user_id uuid, page_id text, ig_id text, username text, token_ciphertext text, updated_at timestamptz default now(), primary key (user_id, ig_id));
      create table facebook_conexoes (user_id uuid, fb_id text, page_id text, username text, token_ciphertext text, primary key (user_id, fb_id));
      create table tiktok_conexoes (user_id uuid primary key, open_id text, display_name text);
      insert into auth.users values ('${A}'), ('${B}'), ('${C}');
      insert into instagram_conexoes (user_id, ig_id, username, token_ciphertext) values ('${A}', '1001', 'loja', 'tok');`);
    const sql = readFileSync(new URL("../../docs/migrations/20261223_publicacoes_redes.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql); // repetir não pode quebrar nem duplicar
    const google = readFileSync(new URL("../../docs/migrations/20270101_youtube_google_negocio.sql", import.meta.url), "utf8");
    await db.exec(google);
    await db.exec(google);
    fila = await import("./publicacoes-fila.server");
    api = await import("./instagram-publicacoes.functions");
    globalThis.fetch = async (url, init) => {
      const doGoogle = await googleSimulado(url, init);
      if (doGoogle) return doGoogle;
      const u = new URL(url), corpo = init.body ? JSON.parse(init.body) : null, partes = u.pathname.split("/").slice(2);
      if (u.host !== "graph.facebook.com") throw new Error(`Chamada externa inesperada: ${url}`);
      if (u.search.includes("access_token")) throw new Error("token no endereço");
      const erro = (e, s = 400) => Response.json({ error: e }, { status: s });
      const [id, acao] = partes;
      if (acao === "content_publishing_limit") return Response.json({ data: [{ quota_usage: meta.uso[id] ?? 0, config: { quota_total: 100, quota_duration: 86400 } }] });
      if (acao === "media") {
        const falha = meta.falhaEntrega[id]?.shift();
        if (falha) return erro(falha);
        const c = `c${++meta.seq}`; meta.containers[c] = { conta: id, estado: meta.estado, corpo };
        return Response.json({ id: c });
      }
      if (acao === "media_publish") {
        const falha = meta.falhaPublicar[id]?.shift();
        if (falha === "caiu-depois") { meta.publicadas.push({ conta: id, corpo: meta.containers[corpo.creation_id].corpo }); meta.containers[corpo.creation_id].estado = "PUBLISHED"; throw new Error("rede"); }
        if (falha === "caiu-antes") throw new Error("rede");
        if (falha) return erro(falha);
        meta.publicadas.push({ conta: id, corpo: meta.containers[corpo.creation_id].corpo }); meta.containers[corpo.creation_id].estado = "PUBLISHED";
        return Response.json({ id: `m${++meta.seq}` });
      }
      if (meta.containers[id]) return Response.json({ status_code: meta.containers[id].estado, status: meta.containers[id].detalhe });
      if (acao === "comments") return meta.semComentario ? erro({ code: 10, message: "sem permissão" }) : Response.json({ id: "k" });
      return Response.json({ permalink: `https://instagram.test/${id}` });
    };
  });
  afterAll(async () => { globalThis.fetch = originalFetch; await db.close(); });
  beforeEach(async () => {
    await db.exec(`delete from publicacoes; delete from publicacao_arquivos; delete from instagram_conexoes; delete from facebook_conexoes; delete from tiktok_conexoes; delete from google_redes_conexoes; delete from redes_contas;
      insert into instagram_conexoes (user_id, ig_id, username, token_ciphertext) values ('${A}', '1001', 'loja', 'tok'), ('${A}', '1002', 'filial', 'tok'), ('${B}', '2001', 'outra', 'tok'), ('${C}', '3001', 'terceira', 'tok');`);
    meta = { seq: 0, uso: {}, containers: {}, publicadas: [], falhaEntrega: {}, falhaPublicar: {}, estado: "FINISHED" };
    google = { sessoes: {}, videos: [], posts: [], falhas: [], estado: "LIVE", aberturas: 0 };
    guardados = new Map(); emails = []; semAcesso = new Set(); falhaStorage = false;
    contexto = { userId: A, isOwner: true, memberPermissions: null };
  });

  test("publicar agora: sai na conta certa e o arquivo é apagado", async () => {
    await salvar([destino("1001")]);
    expect((await destinos())[0]).toMatchObject({ status: "publicado", permalink: expect.stringContaining("instagram.test") });
    expect([saiu("1001"), guardados.size, (await todos("select 1 from publicacao_arquivos")).length]).toEqual([1, 0, 0]);
  });

  test("uma conta falha e a outra sai; repetir vale só para a que falhou", async () => {
    meta.falhaEntrega["1002"] = [{ code: 36003, error_subcode: 2207009, message: "proporção" }];
    await salvar([destino("1001"), destino("1002")]);
    let [um1, dois] = await destinos();
    expect([um1.status, dois.status, dois.erro]).toEqual(["publicado", "erro", "proporção"]);
    expect(guardados.size).toBe(1); // a conta que falhou ainda precisa do arquivo
    await api.repetirPostagemInstagram({ data: { id: dois.id } });
    await rodada();
    expect([saiu("1001"), saiu("1002"), guardados.size]).toEqual([1, 1, 0]);
  });

  test("cada conta tem legenda e horário próprios", async () => {
    await salvar([destino("1001", { legenda: "agora" }), destino("1002", { legenda: "depois", agendadoPara: daqui(120) })]);
    expect(meta.publicadas.map((p) => p.corpo.caption)).toEqual(["agora"]);
    expect(guardados.size).toBe(1);
    await passar(121); await rodada();
    expect(meta.publicadas.map((p) => p.corpo.caption)).toEqual(["agora", "depois"]);
    expect(guardados.size).toBe(0);
  });

  test("limite esgotado segura só a própria conta, sem enviar os arquivos", async () => {
    meta.uso["1001"] = 100;
    await salvar([destino("1001"), destino("1002")]);
    const [cheia, livre] = await destinos();
    expect([cheia.status, cheia.aviso.includes("limite"), livre.status]).toEqual(["agendado", true, "publicado"]);
    expect(Object.values(meta.containers).filter((c) => c.conta === "1001")).toHaveLength(0);
    expect(await um("select limite_uso, limite_total from redes_contas where conta_id = '1001'")).toEqual({ limite_uso: 100, limite_total: 100 });
    meta.uso["1001"] = 99; await passar(11); await rodada();
    expect([saiu("1001"), saiu("1002")]).toEqual([1, 1]);
  });

  test("agendada: envia antes, apaga o arquivo e publica só no horário", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) })]);
    await rodada();
    expect([(await destinos())[0].status, guardados.size]).toEqual(["agendado", 1]);
    await passar(50); await rodada();
    expect([(await destinos())[0].status, guardados.size, saiu("1001")]).toEqual(["pronto", 0, 0]);
    await passar(11); await rodada();
    expect(saiu("1001")).toBe(1);
  });

  test("arquivo só é apagado depois que a Meta termina de processar", async () => {
    meta.estado = "IN_PROGRESS";
    await salvar([destino("1001", { tipo: "REELS" })], [{ tipo: "VIDEO", caminho: await subir("VIDEO") }]);
    expect([(await destinos())[0].status, guardados.size]).toEqual(["processando", 1]);
    Object.values(meta.containers).forEach((c) => { c.estado = "FINISHED"; });
    await passar(1); await rodada();
    expect([saiu("1001"), guardados.size]).toEqual([1, 0]);
  });

  test("carrossel mantém a ordem dos itens", async () => {
    const midias = []; for (let i = 0; i < 7; i++) midias.push(...await foto());
    await salvar([destino("1001", { tipo: "CARROSSEL" })], midias);
    const filhos = meta.publicadas[0].corpo.children.split(",").map((c) => meta.containers[c].corpo.image_url.replace("https://arquivos.test/", ""));
    expect(filhos).toEqual(midias.map((m) => m.caminho));
  });

  test("resposta perdida depois de publicar: confirma na Meta e não repete", async () => {
    meta.falhaPublicar["1001"] = ["caiu-depois"];
    await salvar([destino("1001")]);
    expect((await destinos())[0].status).toBe("publicando");
    await passar(3); await rodada(); await passar(3); await rodada();
    expect([(await destinos())[0].status, saiu("1001")]).toEqual(["publicado", 1]);
  });

  test("resposta perdida antes de publicar: a Meta confirma que não saiu e o sistema publica", async () => {
    meta.falhaPublicar["1001"] = ["caiu-antes"];
    await salvar([destino("1001")]);
    await passar(3); await rodada(); await passar(1); await rodada();
    expect([(await destinos())[0].status, saiu("1001")]).toEqual(["publicado", 1]);
  });

  test("falha passageira na entrega tenta de novo, com fim", async () => {
    const f = { code: -1, error_subcode: 2207001, message: "instável" };
    meta.falhaEntrega["1001"] = [f]; meta.falhaEntrega["1002"] = [f, f, f, f];
    await salvar([destino("1001"), destino("1002")]);
    for (let i = 0; i < 5; i++) { await passar(10); await rodada(); }
    const [boa, ruim] = await destinos();
    expect([boa.status, ruim.status, ruim.tentativas, saiu("1002")]).toEqual(["publicado", "erro", 3, 0]);
  });

  test("mais de 1h atrasada pede confirmação; confirmar publica", async () => {
    semAcesso.add(A);
    await salvar([destino("1001", { agendadoPara: daqui(5) })]);
    for (let i = 0; i < 8; i++) { await passar(10); await rodada(); }
    semAcesso.clear(); await rodada();
    const [d] = await destinos();
    expect([d.status, saiu("1001")]).toEqual(["vencido", 0]);
    await api.repetirPostagemInstagram({ data: { id: d.id } }); await rodada();
    expect(saiu("1001")).toBe(1);
  });

  test("cliente sem assinatura com muitos posts não trava os outros", async () => {
    semAcesso.add(A);
    for (let i = 0; i < 15; i++) await salvar([destino("1001")]);
    await db.query("update publicacao_destinos set proxima_em = null");
    contexto = { userId: B, isOwner: true, memberPermissions: null };
    const midias = await foto();
    await db.query(`select publicacao_criar($1, $2, $3, $4)`, [B, JSON.stringify(midias), midias.map((m) => m.caminho), JSON.stringify([{ rede: "instagram", conta_id: "2001", tipo: "FOTO" }])]);
    // O post de B é o mais novo da fila: só sai nesta rodada porque os clientes se revezam.
    await rodada();
    expect([saiu("2001"), saiu("1001")]).toEqual([1, 0]);
  });

  test("100 clientes no mesmo horário: preparados antes, saem em até 2 rodadas e uma vez cada", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => [`dddddddd-0000-4000-8000-${String(i).padStart(12, "0")}`, String(50000 + i)]);
    await db.query("begin");
    for (const [u, c] of ids) {
      await db.query("insert into auth.users values ($1)", [u]);
      await db.query("insert into instagram_conexoes (user_id, ig_id, username, token_ciphertext) values ($1, $2, $2, 'tok')", [u, c]);
      await db.query("select publicacao_criar($1, $2, '{}', $3)", [u, JSON.stringify([{ tipo: "IMAGE", url: "https://x.test/a.jpg" }]), JSON.stringify([{ rede: "instagram", conta_id: c, tipo: "FOTO", agendado_para: daqui(14) }])]);
    }
    await db.query("commit");
    for (let i = 0; i < 3; i++) await fila.rodadaPublicacoes();
    expect([meta.publicadas.length, (await um("select count(*)::int n from publicacao_destinos where status = 'pronto'")).n]).toEqual([0, 100]);
    await passar(15);
    await fila.rodadaPublicacoes(); expect(meta.publicadas.length).toBe(60);
    await fila.rodadaPublicacoes(); expect(meta.publicadas.length).toBe(100);
    expect(new Set(meta.publicadas.map((p) => p.conta)).size).toBe(100);
    await db.query("delete from auth.users where id::text like 'dddddddd%'");
  });

  test("duas rodadas ao mesmo tempo não publicam em dobro", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(30) })]);
    await passar(31);
    await Promise.all([rodada(), rodada(), rodada()]);
    expect(saiu("1001")).toBe(1);
  });

  test("cancelar uma conta não afeta a outra, nem apaga o arquivo dela", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) }), destino("1002", { agendadoPara: daqui(60) })]);
    await api.excluirPostagemInstagram({ data: { id: (await destinos())[0].id } });
    expect([(await destinos()).length, guardados.size]).toEqual([1, 1]);
    await passar(61); await rodada();
    expect([saiu("1001"), saiu("1002"), guardados.size]).toEqual([0, 1, 0]);
  });

  test("cancelar a última conta apaga a publicação e o arquivo", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) })]);
    await api.excluirPostagemInstagram({ data: { id: (await destinos())[0].id } });
    expect([(await todos("select 1 from publicacoes")).length, guardados.size]).toEqual([0, 0]);
  });

  test("exclusão que falha é repetida; envio abandonado some depois de 24h", async () => {
    falhaStorage = true;
    await salvar([destino("1001")]);
    await subir();
    expect([saiu("1001"), guardados.size]).toEqual([1, 2]);
    falhaStorage = false; await passar(5); await rodada();
    expect(guardados.size).toBe(1);
    await passar(60 * 24 + 1); await rodada();
    expect(guardados.size).toBe(0);
  });

  test("falha parada por 7 dias libera o arquivo e a repetição pede outro envio", async () => {
    meta.falhaEntrega["1001"] = [{ code: 100, error_subcode: 2207026, message: "formato" }];
    await salvar([destino("1001")]);
    await passar(60 * 24 * 6); await rodada(); expect(guardados.size).toBe(1);
    await passar(60 * 24 * 2); await rodada(); expect(guardados.size).toBe(0);
    await expect(api.repetirPostagemInstagram({ data: { id: (await destinos())[0].id } })).rejects.toThrow("já foi apagado");
  });

  test("desconectar para os posts só daquela conta; reconectar permite repetir", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) }), destino("1002", { agendadoPara: daqui(60) })]);
    await db.query("delete from instagram_conexoes where ig_id = '1001'");
    let [fora, dentro] = await destinos();
    expect([fora.status, fora.erro.includes("desconectada"), dentro.status]).toEqual(["erro", true, "agendado"]);
    await expect(api.repetirPostagemInstagram({ data: { id: fora.id } })).rejects.toThrow("não está conectada");
    await db.query(`insert into instagram_conexoes (user_id, ig_id, username, token_ciphertext) values ('${A}', '1001', 'loja', 'tok')`);
    await api.repetirPostagemInstagram({ data: { id: fora.id } }); await rodada();
    expect(saiu("1001")).toBe(1);
  });

  test("avisa por e-mail uma vez, só o dono da publicação", async () => {
    meta.falhaEntrega["1001"] = [{ code: 100, error_subcode: 2207026, message: "formato" }];
    await salvar([destino("1001")]);
    await Promise.all([fila.avisarFalhas(), fila.avisarFalhas()]); await fila.avisarFalhas();
    expect(emails.map((e) => [e[0], e[1], e[2].templateData.conta])).toEqual([["publicacao-falhou", "a@teste.local", "loja"]]);
  });

  test("primeiro comentário recusado vira aviso, sem derrubar a publicação", async () => {
    meta.semComentario = true;
    await salvar([destino("1001", { opcoes: { primeiroComentario: "oi" } })]);
    const [d] = await destinos();
    expect([d.status, d.aviso]).toEqual(["publicado", "Publicado, mas o primeiro comentário não foi enviado."]);
  });

  test("não publica em conta de outro cliente nem usa arquivo de outro cliente", async () => {
    await expect(salvar([destino("2001")])).rejects.toThrow("não está conectada");
    const meu = await foto();
    contexto = { userId: B, isOwner: true, memberPermissions: null };
    await expect(salvar([destino("2001")], meu)).rejects.toThrow("Arquivo inválido");
    expect((await destinos()).length).toBe(0);
  });

  test("o mesmo arquivo não entra em duas publicações e o servidor confere o tamanho", async () => {
    const m = await foto();
    await salvar([destino("1001", { agendadoPara: daqui(60) })], m);
    await expect(salvar([destino("1002")], m)).rejects.toThrow("não está mais disponível");
    expect(await api.descartarArquivoPostagem({ data: { caminho: m[0].caminho } })).toEqual({ ok: false });
    const grande = await foto(); guardados.set(grande[0].caminho, 9 * 1024 * 1024);
    await expect(salvar([destino("1002")], grande)).rejects.toThrow("8 MB");
    await expect(salvar([destino("1002")], [{ tipo: "IMAGE", caminho: `${A}/agendadas/naoexiste.jpg` }])).rejects.toThrow("não terminou");
  });

  test("colaborador sem permissão é recusado no servidor", async () => {
    contexto = { userId: A, isOwner: false, memberPermissions: ["instagram.direct"] };
    for (const f of [api.salvarPublicacaoRedes, api.salvarPostagemInstagram, api.painelPostagensInstagram, api.secoesPublicacao, api.excluirPostagemInstagram, api.repetirPostagemInstagram, api.prepararArquivoPostagem, api.descartarArquivoPostagem]) {
      await expect(f({ data: {} })).rejects.toThrow("permissão");
    }
    contexto = { userId: A, isOwner: false, memberPermissions: ["instagram.publicar"] };
    await salvar([destino("1001")]);
    expect(saiu("1001")).toBe(1);
  });

  test("uma seção por conta de cada rede, com limite e totais próprios", async () => {
    await db.exec(`insert into facebook_conexoes values ('${A}', '9001', '9001', 'Pagina', 't'); insert into tiktok_conexoes values ('${A}', 'tk1', 'Tik')`);
    meta.uso["1001"] = 7;
    await salvar([destino("1001"), destino("1002", { agendadoPara: daqui(60) })]);
    const { secoes } = await api.secoesPublicacao();
    expect(secoes.map((s) => [s.rede, s.nome, s.podePublicar, s.agendadas, s.limite?.uso ?? null])).toEqual([
      ["facebook", "Pagina", false, 0, null], ["instagram", "filial", true, 1, null], ["instagram", "loja", true, 0, 7], ["tiktok", "Tik", false, 0, null]]);
    await expect(salvar([destino("9001", { rede: "facebook" })])).rejects.toThrow("Ainda não é possível publicar no Facebook");
  });

  test("a tela atual continua lendo a lista", async () => {
    await api.salvarPostagemInstagram({ data: { igId: "1001", tipo: "FOTO", legenda: "oi", midias: await foto(), opcoes: {}, agendadoPara: daqui(10) } });
    const p = await api.painelPostagensInstagram({ data: { igId: "1001" } });
    expect(p.postagens.map((x) => [x.status, x.itens, x.legenda])).toEqual([["agendado", 1, "oi"]]);
    expect([p.falha, p.ativacaoPendente, p.limite.total]).toEqual([false, false, 100]);
  });

  test("o banco recusa dados inválidos", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) })]);
    const { publicacao_id: pid, id } = (await destinos())[0];
    const novo = (rede, conta, tipo) => db.query("insert into publicacao_destinos (publicacao_id, user_id, rede, conta_id, tipo) values ($1, $2, $3, $4, $5)", [pid, A, rede, conta, tipo]);
    await expect(novo("orkut", "1001", "FOTO")).rejects.toThrow();
    await expect(novo("instagram", "1002", "TEXTO")).rejects.toThrow("formato");
    await expect(novo("instagram", "1001", "FOTO")).rejects.toThrow("unico");
    await expect(novo("instagram", "2001", "FOTO")).rejects.toThrow("não conectada");
    for (const s of ["status = 'xx'", "status = 'publicado'", "status = 'publicado', publicado_em = now()", "status = 'erro'", "status = 'pronto'", "legenda = repeat('a', 2201)", "conta_id = '1002'"]) {
      await expect(db.query(`update publicacao_destinos set ${s} where id = $1`, [id])).rejects.toThrow();
    }
    await db.query("update publicacao_destinos set status = 'publicado', publicado_em = now(), media_id = 'm' where id = $1", [id]);
    await expect(db.query("update publicacao_destinos set status = 'agendado' where id = $1", [id])).rejects.toThrow("não volta para a fila");
  });

  test("visitantes e usuários logados não alcançam as tabelas nem as funções", async () => {
    for (const papel of ["anon", "authenticated"]) for (const sql of ["select * from publicacoes", "select * from publicacao_destinos", "select * from redes_contas", "select * from publicacao_arquivos", "select * from publicacoes_reservar()"]) {
      await db.exec(`set role ${papel}`);
      await expect(db.query(sql)).rejects.toThrow("permission denied");
      await db.exec("reset role");
    }
  });

  test("excluir o usuário leva junto só os dados dele", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) })]);
    contexto = { userId: B, isOwner: true, memberPermissions: null };
    await salvar([destino("2001", { agendadoPara: daqui(60) })]);
    await db.query("begin"); await db.query("delete from auth.users where id = $1", [A]);
    expect((await destinos()).map((d) => d.conta_id)).toEqual(["2001"]);
    await db.query("rollback");
  });

  const conectarGoogle = (servico, conta, dados = {}) => db.query(`insert into google_redes_conexoes (user_id, servico, access_ciphertext, refresh_ciphertext, expires_at, conta_id, conta_nome, conta_dados)
    values ($1, $2, 't', 'r', now() + interval '30 days', $3, 'Nome', $4)`, [A, servico, conta, JSON.stringify(dados)]);
  const contasDe = (rede) => todos("select conta_id, ativa from redes_contas where rede = $1 order by conta_id", [rede]);
  const MB = 1024 * 1024;
  const salvarVideo = async (extra = {}, tamanho = 20 * MB) => {
    const caminho = await subir("VIDEO"), antes = google.aberturas; guardados.set(caminho, tamanho);
    const r = await salvar([destino(CANAL, { rede: "youtube", tipo: "VIDEO", legenda: "desc", opcoes: { youtube: { titulo: "Aula", visibilidade: "public", infantil: false } }, ...extra })], [{ tipo: "VIDEO", caminho }]);
    // Salvar não espera o envio do vídeo: quem envia é a rotina.
    expect(google.aberturas).toBe(antes);
    await fila.rodadaYoutube();
    return r;
  };
  const salvarNegocio = async (extra = {}, midias) => salvar([destino("777", { rede: "google_negocio", tipo: "NOVIDADE", legenda: "Novidade", opcoes: { negocio: {} }, ...extra })], midias);

  test("conexões do Google: sem empresa não cria conta; trocar encerra os agendamentos; apagar desativa", async () => {
    await conectarGoogle("google_negocio", null);
    expect(await contasDe("google_negocio")).toEqual([]);
    await db.query("update google_redes_conexoes set conta_id = '777', conta_dados = '{\"contaPai\":\"accounts/5\"}'");
    await salvarNegocio({ agendadoPara: daqui(60) });
    await db.query("update google_redes_conexoes set conta_id = '888'");
    expect(await contasDe("google_negocio")).toEqual([{ conta_id: "777", ativa: false }, { conta_id: "888", ativa: true }]);
    expect((await destinos())[0]).toMatchObject({ status: "erro", erro: expect.stringContaining("desconectada") });
    await db.query("delete from google_redes_conexoes");
    expect((await contasDe("google_negocio")).every((c) => !c.ativa)).toBe(true);
    await expect(salvarNegocio()).rejects.toThrow("não está conectada");
  });

  test("YouTube: envia em partes, publica uma vez e apaga o arquivo", async () => {
    await conectarGoogle("youtube", CANAL);
    await salvarVideo();
    expect((await destinos())[0]).toMatchObject({ status: "publicado", media_id: "video1", permalink: "https://youtu.be/video1" });
    expect(google.videos).toEqual([{ snippet: { title: "Aula", description: "desc", categoryId: "22" }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } }]);
    expect(guardados.size).toBe(0);
  });

  test("YouTube agendado não sai antes da hora", async () => {
    await conectarGoogle("youtube", CANAL);
    await salvarVideo({ agendadoPara: daqui(10) }); await rodada();
    expect([google.aberturas, (await destinos())[0].status]).toEqual([0, "agendado"]);
    await passar(11); await rodada();
    expect(google.videos).toHaveLength(1);
  });

  test("YouTube: queda no meio continua da parte confirmada", async () => {
    await conectarGoogle("youtube", CANAL); google.falhas = [null, "caiu-antes"];
    await salvarVideo();
    expect([(await destinos())[0].status, google.sessoes.s1.recebidos, guardados.size]).toEqual(["processando", 8 * MB, 1]);
    await passar(2); await rodada();
    expect([(await destinos())[0].status, google.aberturas, google.videos.length]).toEqual(["publicado", 1, 1]);
  });

  test("YouTube: resposta perdida no fim não publica de novo", async () => {
    await conectarGoogle("youtube", CANAL); google.falhas = ["caiu-depois"];
    await salvarVideo({}, MB);
    expect((await destinos())[0].status).toBe("publicando");
    await passar(2); await rodada();
    expect([(await destinos())[0].status, google.videos.length, google.aberturas]).toEqual(["publicado", 1, 1]);
  });

  test("YouTube: sem como confirmar, pede para conferir em vez de reenviar", async () => {
    await conectarGoogle("youtube", CANAL); google.falhas = ["caiu-e-venceu"];
    await salvarVideo({}, MB); await passar(2); await rodada(); await passar(20); await rodada();
    expect((await destinos())[0]).toMatchObject({ status: "erro", erro: expect.stringContaining("Confira no YouTube") });
    expect(google.aberturas).toBe(1);
  });

  test("YouTube: repetir depois de perder a autorização confere a sessão antes de criar outro vídeo", async () => {
    await conectarGoogle("youtube", CANAL); google.falhas = ["caiu-depois"];
    await salvarVideo({}, MB);
    await db.query("update google_redes_conexoes set expires_at = now() - interval '1 hour'"); google.semAutorizacao = true;
    await passar(2); await rodada();
    const [d] = await destinos();
    expect(d).toMatchObject({ status: "erro", erro: expect.stringContaining("Confira no YouTube") });
    expect(await todos("select 1 from google_redes_conexoes")).toEqual([]); // autorização retirada: os códigos são apagados
    await conectarGoogle("youtube", CANAL); google.semAutorizacao = false;
    await api.repetirPostagemInstagram({ data: { id: d.id } }); await rodada();
    expect([(await destinos())[0].status, google.videos.length, google.aberturas]).toEqual(["publicado", 1, 1]);
  });

  test("YouTube: não confirmado na repetição só cria outro se a pessoa insistir", async () => {
    await conectarGoogle("youtube", CANAL); google.falhas = ["caiu-e-venceu"];
    await salvarVideo({}, MB); await passar(2); await rodada();
    const [d] = await destinos();
    expect([d.status, d.container_id]).toEqual(["erro", null]);
    await api.repetirPostagemInstagram({ data: { id: d.id } }); await rodada();
    expect(google.aberturas).toBe(2);
  });

  test("a rotina das outras redes não espera o YouTube", async () => {
    await conectarGoogle("youtube", CANAL);
    await salvarVideo({ agendadoPara: daqui(5) }); await salvar([destino("1001", { agendadoPara: daqui(5) })]); await passar(6);
    await fila.rodadaPublicacoes();
    expect([saiu("1001"), google.aberturas]).toEqual([1, 0]);
    await fila.rodadaYoutube();
    expect(google.videos).toHaveLength(1);
  });

  test("YouTube: limite do dia vira aviso, sem repetir; o Instagram segue", async () => {
    await conectarGoogle("youtube", CANAL); google.recusa = { error: { errors: [{ reason: "quotaExceeded" }] } };
    await salvarVideo({}, MB); await salvar([destino("1001")]); await passar(30); await rodada();
    expect((await todos("select erro from publicacao_destinos where rede = 'youtube'"))[0].erro).toContain("volta amanhã");
    expect([google.aberturas, saiu("1001")]).toEqual([1, 1]);
  });

  test("Google Meu Negócio: publica, e a foto espera a análise do Google", async () => {
    await conectarGoogle("google_negocio", "777", { contaPai: "accounts/5" }); google.estado = "PROCESSING";
    await salvarNegocio({}, await foto());
    expect([(await destinos())[0].status, guardados.size]).toEqual(["publicando", 1]);
    google.estado = "LIVE"; await passar(2); await rodada();
    expect((await destinos())[0]).toMatchObject({ status: "publicado", permalink: "https://g.test/p" });
    expect([google.posts.length, guardados.size]).toEqual([1, 0]);
  });

  test("Google Meu Negócio: resposta perdida reconhece a publicação; se não achar, pede para conferir", async () => {
    await conectarGoogle("google_negocio", "777", { contaPai: "accounts/5" }); google.falhas = ["caiu-depois"];
    await salvarNegocio({}, []); await passar(2); await rodada();
    expect([(await destinos())[0].status, google.posts.length]).toEqual(["publicado", 1]);
    google.falhas = ["caiu-antes"]; await salvarNegocio({ legenda: "Outra" }, []); await passar(5); await rodada();
    expect((await todos("select erro from publicacao_destinos where legenda = 'Outra'"))[0].erro).toContain("Confira no Google");
    expect(google.posts).toHaveLength(1);
  });

  test("Google Meu Negócio: pedido para esperar não cria nada e tenta de novo sozinho", async () => {
    await conectarGoogle("google_negocio", "777", { contaPai: "accounts/5" }); google.falhas = ["espere"];
    await salvarNegocio({}, []);
    expect((await destinos())[0].status).toBe("agendado");
    await passar(2); await rodada();
    expect([(await destinos())[0].status, google.posts.length]).toEqual(["publicado", 1]);
  });

  test("Google Meu Negócio: recusa mostra o motivo e agendada espera a hora", async () => {
    await conectarGoogle("google_negocio", "777", { contaPai: "accounts/5" });
    await salvarNegocio({ agendadoPara: daqui(10) }, []); await rodada();
    expect(google.posts).toHaveLength(0);
    google.estado = "REJECTED"; await passar(11); await rodada();
    expect((await destinos())[0].erro).toContain("recusou");
    google.falhas = ["recusa"]; await salvarNegocio({ legenda: "b" }, []);
    expect((await todos("select erro from publicacao_destinos where legenda = 'b'"))[0].erro).toContain("foto pequena");
  });

  test("quem só publica no YouTube não publica, cancela nem repete no Instagram", async () => {
    await salvar([destino("1001", { agendadoPara: daqui(60) })]);
    const [d] = await destinos();
    contexto = { userId: A, isOwner: false, memberPermissions: ["youtube.publicar"] };
    const midias = await foto();
    await expect(salvar([destino("1001")], midias)).rejects.toThrow("permissão");
    await expect(api.excluirPostagemInstagram({ data: { id: d.id } })).rejects.toThrow("permissão");
    await db.query("update publicacao_destinos set status = 'erro', erro = 'x'");
    await expect(api.repetirPostagemInstagram({ data: { id: d.id } })).rejects.toThrow("permissão");
  });
});
