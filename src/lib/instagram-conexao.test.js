import { afterEach, expect, mock, test } from "bun:test";
let userId = "owner-a";
const rows = new Map();
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (x) => x;
  const chain = { middleware: () => chain, inputValidator: (fn) => { validate = fn; return chain; },
    handler: (fn) => (args = {}) => fn({ data: validate(args.data), context: { userId } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/whatsapp-ai.server", () => ({ encryptApiKey: async (value) => `encrypted:${value}`, decryptApiKey: async (value) => value.replace("encrypted:", "") }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: () => {
  let owner;
  let deleting = false;
  const q = { select: () => q, eq: (_key, value) => { owner = value; return q; },
    upsert: async (row) => { rows.set(row.user_id, row); return { error: null }; },
    delete: () => { deleting = true; return q; },
    maybeSingle: async () => ({ data: rows.get(owner) ?? null, error: null }),
    then: (resolve) => { if (deleting) rows.delete(owner); return Promise.resolve({ error: null }).then(resolve); } };
  return q;
} } }));
const { conectarInstagram, statusConexaoInstagram, desconectarInstagram } = await import("./instagram.functions");
const { obterCredencialInstagram } = await import("./instagram-conexao.server");
const originalFetch = globalThis.fetch;
const oldId = process.env["META_APP_ID"];
const oldSecret = process.env["META_APP_SECRET"];
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (oldId === undefined) delete process.env["META_APP_ID"]; else process.env["META_APP_ID"] = oldId;
  if (oldSecret === undefined) delete process.env["META_APP_SECRET"]; else process.env["META_APP_SECRET"] = oldSecret;
});
test("salva credencial protegida e restaura conexão sem novo login, isolada por dono", async () => {
  process.env["META_APP_ID"] = "test-id";
  process.env["META_APP_SECRET"] = "test-secret";
  globalThis.fetch = mock(async (url) => Response.json(String(url).includes("/oauth/")
    ? { access_token: "long-token" }
    : { data: [{ id: "page", name: "Profile", access_token: "page-token", instagram_business_account: { id: "ig", username: "profile" } }] }));
  const connected = await conectarInstagram({ data: { accessToken: "short-token" } });
  expect(connected).toEqual({ pageId: "page", igId: "ig", username: "profile" });
  expect(rows.get("owner-a").token_ciphertext).toBe("encrypted:page-token");
  expect((await statusConexaoInstagram()).conexao).toEqual(connected);
  expect((await obterCredencialInstagram("owner-a", connected)).token).toBe("page-token");
  userId = "owner-b";
  expect((await statusConexaoInstagram()).conexao).toBeNull();
  await expect(obterCredencialInstagram("owner-b", connected)).rejects.toThrow("não está vinculada");
  userId = "owner-a";
  await desconectarInstagram();
  expect((await statusConexaoInstagram()).conexao).toBeNull();
});