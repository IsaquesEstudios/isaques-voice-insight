import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { planejarConexoes, resumoContasPlano } from "./instagram-contas";
import { LIMITE_INSTAGRAM } from "./planos";
let userId = "owner-a";
let rows = [];
let limite = 1;
mock.module("@/lib/contas-extras.server", () => ({ limitesContasDoDono: async () => ({ instagram: limite, whatsapp: 1 }) }));
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (x) => x;
  const chain = { middleware: () => chain, inputValidator: (fn) => { validate = fn; return chain; },
    handler: (fn) => (args = {}) => fn({ data: validate(args.data), context: { userId, authUserId: userId } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/lib/whatsapp-ai.server", () => ({ encryptApiKey: async (value) => `encrypted:${value}`, decryptApiKey: async (value) => value.replace("encrypted:", "") }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: () => {
  const filtros = {};
  let acao = "select", valor = null;
  const casa = (r) => Object.entries(filtros).every(([k, v]) => r[k] === v);
  const executar = () => {
    if (acao === "insert") { rows.push({ ...valor }); return { data: null, error: null }; }
    if (acao === "update") { rows.filter(casa).forEach((r) => Object.assign(r, valor)); return { data: null, error: null }; }
    if (acao === "delete") { rows = rows.filter((r) => !casa(r)); return { data: null, error: null }; }
    return { data: rows.filter(casa), error: null };
  };
  const q = { select: () => q, order: () => q, eq: (k, v) => { filtros[k] = v; return q; },
    insert: (row) => { acao = "insert"; valor = row; return q; },
    update: (row) => { acao = "update"; valor = row; return q; },
    delete: () => { acao = "delete"; return q; },
    maybeSingle: async () => { const r = executar(); return { data: r.data?.[0] ?? null, error: null }; },
    then: (resolve) => Promise.resolve(executar()).then(resolve) };
  return q;
} } }));
const { conectarInstagram, obterConfigInstagram, statusConexaoInstagram, desconectarInstagram } = await import("./instagram.functions");
const { obterCredencialInstagram } = await import("./instagram-conexao.server");
const originalFetch = globalThis.fetch;
const oldId = process.env["META_APP_ID"];
const oldSecret = process.env["META_APP_SECRET"];
const pagina = (n) => ({ id: `page-${n}`, name: `Profile ${n}`, access_token: `page-token-${n}`, instagram_business_account: { id: `ig-${n}`, username: `profile${n}` } });
const meta = (paginas) => { globalThis.fetch = mock(async (url) => Response.json(String(url).includes("/oauth/") ? { access_token: "long-token" } : { data: paginas })); };
const metaUnificada = (contas) => {
  const urls = [];
  globalThis.fetch = mock(async (url) => {
    urls.push(String(url));
    if (String(url).includes("/oauth/access_token")) return Response.json({ access_token: "system-user-token" });
    if (String(url).includes("/me/assigned_instagram_accounts")) return Response.json({ data: contas });
    return Response.json({ success: true });
  });
  return urls;
};
beforeEach(() => { rows = []; limite = 1; userId = "owner-a"; process.env["META_APP_ID"] = "test-id"; process.env["META_APP_SECRET"] = "test-secret"; });
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (oldId === undefined) delete process.env["META_APP_ID"]; else process.env["META_APP_ID"] = oldId;
  if (oldSecret === undefined) delete process.env["META_APP_SECRET"]; else process.env["META_APP_SECRET"] = oldSecret;
});
test("login unificado troca o código no servidor e conecta Instagram sem Página do Facebook", async () => {
  const urls = metaUnificada([{ id: "ig-unificado", username: "perfilsemfacebook" }]);
  const cfg = await obterConfigInstagram();
  expect(cfg).toEqual({ appId: "test-id", configId: "2270778740529998", configurado: true });
  const conectado = await conectarInstagram({ data: { code: "codigo-autorizacao" } });
  expect(conectado).toEqual({ pageId: "ig-unificado", igId: "ig-unificado", username: "perfilsemfacebook", foraDoPlano: 0 });
  expect(rows[0].page_id).toBe("ig-unificado");
  expect(rows[0].token_ciphertext).toBe("encrypted:system-user-token");
  expect(urls.some((url) => url.includes("code=codigo-autorizacao"))).toBe(true);
  expect(urls.some((url) => url.includes("fb_exchange_token"))).toBe(false);
  expect(urls.some((url) => url.includes("/me/accounts"))).toBe(false);
});
test("login unificado pelo redirecionamento mobile envia redirect_uri na troca do código e rejeita URL inválida", async () => {
  const urls = metaUnificada([{ id: "ig-mobile", username: "lojamobile" }]);
  const redirectUri = "https://app.omniasyn.com/instagram-configuracoes";
  const conectado = await conectarInstagram({ data: { code: "codigo-mobile", redirectUri } });
  expect(conectado).toEqual({ pageId: "ig-mobile", igId: "ig-mobile", username: "lojamobile", foraDoPlano: 0 });
  expect(urls.some((url) => url.includes("code=codigo-mobile") && url.includes(`redirect_uri=${encodeURIComponent(redirectUri)}`))).toBe(true);
  expect(() => conectarInstagram({ data: { code: "codigo-mobile", redirectUri: "http://inseguro.test/cb" } })).toThrow("URL de retorno inválida");
});
test("salva credencial protegida e restaura conexão sem novo login, isolada por dono", async () => {
  meta([pagina(1)]);
  const connected = await conectarInstagram({ data: { accessToken: "short-token" } });
  expect(connected).toEqual({ pageId: "page-1", igId: "ig-1", username: "profile1", foraDoPlano: 0 });
  const conexao = { pageId: "page-1", igId: "ig-1", username: "profile1" };
  expect(rows[0].token_ciphertext).toBe("encrypted:page-token-1");
  const status = await statusConexaoInstagram();
  expect(status.conexao).toEqual(conexao);
  expect(status.contas).toEqual([conexao]);
  expect((await obterCredencialInstagram("owner-a", conexao)).token).toBe("page-token-1");
  userId = "owner-b";
  expect((await statusConexaoInstagram()).contas).toEqual([]);
  await expect(obterCredencialInstagram("owner-b", conexao)).rejects.toThrow("não está vinculada");
  userId = "owner-a";
  await desconectarInstagram({ data: { igId: "ig-1" } });
  expect((await statusConexaoInstagram()).conexao).toBeNull();
});
test("o plano de R$ 250 permite somente 1 conta do Instagram", async () => {
  expect(LIMITE_INSTAGRAM).toBe(1);
  meta([pagina(1)]);
  await conectarInstagram({ data: { accessToken: "short-token" } });
  meta([pagina(2)]);
  await expect(conectarInstagram({ data: { accessToken: "short-token" } })).rejects.toThrow("Seu plano inclui 1 conta do Instagram");
  expect(rows.map((r) => r.ig_id)).toEqual(["ig-1"]);
});
test("reconectar a mesma conta renova o acesso e ignora contas além do limite", async () => {
  meta([pagina(1)]);
  await conectarInstagram({ data: { accessToken: "short-token" } });
  rows[0].token_ciphertext = "antigo";
  meta([pagina(2), pagina(1)]);
  const r = await conectarInstagram({ data: { accessToken: "short-token" } });
  expect(r).toEqual({ pageId: "page-1", igId: "ig-1", username: "profile1", foraDoPlano: 1 });
  expect(rows).toHaveLength(1);
  expect(rows[0].token_ciphertext).toBe("encrypted:page-token-1");
});
test("desconectar remove só a conta escolhida", async () => {
  rows = [{ user_id: "owner-a", ig_id: "ig-1", page_id: "page-1", username: "a" }, { user_id: "owner-a", ig_id: "ig-2", page_id: "page-2", username: "b" }];
  await desconectarInstagram({ data: { igId: "ig-2" } });
  expect(rows.map((r) => r.ig_id)).toEqual(["ig-1"]);
  expect((await obterCredencialInstagram("owner-a", { pageId: "page-1", igId: "ig-1" })).username).toBe("a");
});
test("com limite maior, novas contas entram até completar as vagas", () => {
  expect(planejarConexoes(["a"], ["a", "b", "c", "b"], 2)).toEqual({ atualizar: ["a"], adicionar: ["b"], foraDoPlano: 1 });
  expect(planejarConexoes([], ["a"], 1)).toEqual({ atualizar: [], adicionar: ["a"], foraDoPlano: 0 });
  expect(resumoContasPlano(1, 1)).toBe("1 de 1 conta do Instagram incluída no seu plano.");
});
test("Instagram permite duas contas após contratar um adicional e recusa a terceira", async () => {
  limite = 2;
  meta([pagina(1), pagina(2)]);
  await conectarInstagram({ data: { accessToken: "short-token" } });
  expect(rows.map((r) => r.ig_id)).toEqual(["ig-1", "ig-2"]);
  expect((await statusConexaoInstagram()).limite).toBe(2);
  meta([pagina(3)]);
  await expect(conectarInstagram({ data: { accessToken: "short-token" } })).rejects.toThrow("2 contas");
});
