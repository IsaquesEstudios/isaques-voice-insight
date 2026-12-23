import { beforeEach, afterEach, expect, mock, test } from "bun:test";
let numeros, limite = 1, candidatos;
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validator = (x) => x;
  const c = { middleware: () => c, inputValidator: (v) => { validator = v; return c; }, handler: (fn) => (args = {}) => fn({ data: validator(args.data), context: { userId: "owner-test" } }) }; return c;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/lib/contas-extras.server", () => ({ limitesContasDoDono: async () => ({ whatsapp: limite, instagram: 1 }) }));
mock.module("./whatsapp-modelo-notificacao.server", () => ({ garantirModeloNotificacao: async () => {} }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: (table) => {
  let value, head = false;
  const result = () => {
    if (value && table === "whatsapp_numeros") for (const n of Array.isArray(value) ? value : [value]) {
      const atual = numeros.find((x) => x.phone_number_id === n.phone_number_id);
      if (atual) Object.assign(atual, n); else numeros.push(n);
    }
    return { data: head ? null : table === "whatsapp_numeros" ? numeros : [{ waba_id: "waba-test", access_token: "fake-meta-token" }], count: numeros.length, error: null };
  };
  const q = { select: (_fields, options) => { head = Boolean(options?.head); return q; }, eq: () => q, upsert: (v) => { value = v; return q; },
    maybeSingle: async () => ({ data: { access_token: "fake-meta-token" }, error: null }), then: (resolve) => Promise.resolve(result()).then(resolve) }; return q;
} } }));
const originalFetch = globalThis.fetch;
const oldId = process.env["META_APP_ID"], oldSecret = process.env["META_APP_SECRET"];
beforeEach(() => {
  numeros = [{ id: "local-a", phone_number_id: "a" }]; candidatos = [{ id: "a", platform_type: "CLOUD_API" }, { id: "b", platform_type: "CLOUD_API" }]; limite = 1;
  process.env["META_APP_ID"] = "test"; process.env["META_APP_SECRET"] = "test";
  globalThis.fetch = mock(async (url) => {
    const u = String(url);
    if (u.includes("oauth/access_token")) return Response.json({ access_token: "fake-meta-token" });
    if (u.includes("debug_token")) return Response.json({ data: { is_valid: true, granular_scopes: [{ scope: "whatsapp_business_management", target_ids: ["waba-test"] }, { scope: "whatsapp_business_messaging", target_ids: ["waba-test"] }] } });
    if (u.includes("phone_numbers")) return Response.json({ data: candidatos });
    return Response.json({});
  });
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (oldId === undefined) delete process.env["META_APP_ID"]; else process.env["META_APP_ID"] = oldId;
  if (oldSecret === undefined) delete process.env["META_APP_SECRET"]; else process.env["META_APP_SECRET"] = oldSecret;
});
const { conectarWhatsapp, sincronizarNumerosWhatsapp, cadastrarNumeroWhatsapp } = await import("./whatsapp.functions");
test("conexão WhatsApp recusa segundo número sem adicional", async () => {
  await expect(conectarWhatsapp({ data: { code: "test", wabaId: "waba-test", phoneNumberId: "b" } })).rejects.toThrow("R$ 50/mês");
  expect(numeros.map((n) => n.phone_number_id)).toEqual(["a"]);
});
test("conexão WhatsApp permite segundo número após contratar +1 conta", async () => {
  limite = 2;
  await conectarWhatsapp({ data: { code: "test", wabaId: "waba-test", phoneNumberId: "b" } });
  expect(numeros.map((n) => n.phone_number_id)).toEqual(["a", "b"]);
});
test("sincronizar números não contorna o limite contratado", async () => {
  await sincronizarNumerosWhatsapp();
  expect(numeros.map((n) => n.phone_number_id)).toEqual(["a"]);
});
test("cadastro direto recusa novo número antes de enviá-lo à Meta", async () => {
  await expect(cadastrarNumeroWhatsapp({ data: { wabaId: "waba-test", ddi: "55", numero: "11987654321", nomeExibicao: "Teste", metodo: "SMS" } })).rejects.toThrow("R$ 50/mês");
  expect(globalThis.fetch).not.toHaveBeenCalled();
});