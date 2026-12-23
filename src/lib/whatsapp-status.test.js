import { afterEach, beforeEach, expect, mock, test } from "bun:test";

mock.module("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn) => () => fn({ context: { userId: "owner-a" } }) };
    return chain;
  },
}));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
let updates = [];
mock.module("@/integrations/supabase/chat-db.server", () => ({
  chatDb: { from: (table) => {
    const filters = [];
    const query = {
      select: () => query, order: () => query,
      eq: (key, value) => { filters.push([key, value]); return query; },
      update: (value) => { updates.push({ value, filters }); return query; },
      then: (resolve) => Promise.resolve({ error: null, data: table === "whatsapp_accounts"
        ? [{ waba_id: "waba-a", access_token: "test-token" }]
        : [{ id: "local-a", waba_id: "waba-a", phone_number_id: "number-a", status: "pendente", nome: "Atendimento" }] }).then(resolve),
    };
    return query;
  } },
}));
const { listarNumerosWhatsapp } = await import("./whatsapp.functions");
const originalFetch = globalThis.fetch;
let meta;
let requests;
let registrationFails;
beforeEach(() => {
  updates = []; requests = []; registrationFails = false;
  meta = { id: "number-a", code_verification_status: "VERIFIED", status: "OFFLINE", platform_type: "CLOUD_API" };
  globalThis.fetch = mock(async (url, options) => {
    requests.push({ url: String(url), options });
    if (String(url).endsWith("/register")) return new Response(JSON.stringify(registrationFails ? { error: { message: "Ativação recusada" } } : { success: true }), { status: registrationFails ? 400 : 200 });
    if (String(url).includes("/phone_numbers?")) return new Response(JSON.stringify({ data: [meta] }));
    return new Response(JSON.stringify({ ...meta, status: "CONNECTED" }));
  });
});
afterEach(() => { globalThis.fetch = originalFetch; });

test("ativa automaticamente propriedade VERIFIED na Cloud API e confirma status real", async () => {
  const result = await listarNumerosWhatsapp();
  expect(requests.filter((r) => r.url.endsWith("/register"))).toHaveLength(1);
  expect(JSON.parse(requests.find((r) => r.url.endsWith("/register")).options.body).messaging_product).toBe("whatsapp");
  expect(result[0].status).toBe("conectado");
  expect(result[0].nome).toBe("Atendimento");
  expect(updates[0].filters).toContainEqual(["user_id", "owner-a"]);
});
test("CONNECTED em coexistência não pede SMS nem registra novamente", async () => {
  meta = { ...meta, status: "CONNECTED", platform_type: "SMB", code_verification_status: "NOT_VERIFIED" };
  const result = await listarNumerosWhatsapp();
  expect(result[0].status).toBe("conectado");
  expect(requests).toHaveLength(1);
});
test("não ativa número sem propriedade verificada", async () => {
  meta.code_verification_status = "NOT_VERIFIED";
  expect((await listarNumerosWhatsapp())[0].status).toBe("offline");
  expect(requests).toHaveLength(1);
});
test("não registra números SMB offline", async () => {
  meta.platform_type = "SMB";
  await listarNumerosWhatsapp();
  expect(requests).toHaveLength(1);
});
test("falha de ativação não transforma número em conectado", async () => {
  registrationFails = true;
  const result = await listarNumerosWhatsapp();
  expect(result[0].status).toBe("offline");
  expect(result[0].activation_error).toBe("Ativação recusada");
});
test("não ativa número da Meta que não pertence à lista da conta", async () => {
  meta.id = "other-number";
  await listarNumerosWhatsapp();
  expect(requests).toHaveLength(1);
  expect(updates).toHaveLength(0);
});