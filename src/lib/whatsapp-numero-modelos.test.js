import { beforeEach, describe, expect, mock, test } from "bun:test";
mock.module("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (input) => input;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn) => {
        validate = fn;
        return chain;
      },
      handler: (fn) => (args = {}) => fn({
        data: validate(args.data),
        context: { userId: "owner-a" }
      })
    };
    return chain;
  }
}));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
let allowed = true;
let calls = [];
mock.module("@/integrations/supabase/chat-db.server", () => ({
  chatDb: { from: (table) => {
    const query = {
      update: (value) => {
        calls.push({ table, action: "update", value });
        return query;
      },
      select: () => query,
      eq: (column, value) => {
        calls.push({ table, action: column, value });
        return query;
      },
      maybeSingle: async () => ({ data: allowed ? { id: "number-a", waba_id: "waba-a" } : null, error: null }),
      then: (resolve) => Promise.resolve({ data: [{ waba_id: "waba-a", access_token: "test-token" }], error: null }).then(resolve)
    };
    return query;
  } }
}));
const { salvarNomeNumeroWhatsapp } = await import("./whatsapp.functions");
const { listarTemplatesWhatsapp } = await import("./whatsapp-templates.functions");
beforeEach(() => {
  calls = [];
  allowed = true;
});
describe("Nomes opcionais por número", () => {
  test("salva o nome apenas para a conta autenticada", async () => {
    await salvarNomeNumeroWhatsapp({ data: { id: "number-a", nome: "  Atendimento  " } });
    expect(calls).toContainEqual({ table: "whatsapp_numeros", action: "update", value: { nome: "Atendimento" } });
    expect(calls).toContainEqual({ table: "whatsapp_numeros", action: "user_id", value: "owner-a" });
  });
  test("nome vazio remove o apelido para permitir o telefone como padrão", async () => {
    await salvarNomeNumeroWhatsapp({ data: { id: "number-a", nome: "  " } });
    expect(calls).toContainEqual({ table: "whatsapp_numeros", action: "update", value: { nome: null } });
  });
});
describe("Modelos por número", () => {
  test("consulta a Meta na conta comercial do número selecionado", async () => {
    const original = globalThis.fetch;
    const requested = [];
    globalThis.fetch = mock(async (url) => {
      requested.push(String(url));
      return new Response(JSON.stringify({ data: [{ id: "template-a", name: "aviso", language: "pt_BR", category: "UTILITY", status: "APPROVED" }] }));
    });
    try {
      const result = await listarTemplatesWhatsapp({ data: { phoneNumberId: "number-a" } });
      expect(requested[0]).toContain("/waba-a/message_templates");
      expect(result[0]?.wabaId).toBe("waba-a");
      expect(calls).toContainEqual({ table: "whatsapp_numeros", action: "user_id", value: "owner-a" });
      expect(calls).toContainEqual({ table: "whatsapp_accounts", action: "waba_id", value: "waba-a" });
    } finally {
      globalThis.fetch = original;
    }
  });
  test("não libera modelos de um número fora da conta", async () => {
    allowed = false;
    await expect(listarTemplatesWhatsapp({ data: { phoneNumberId: "other-number" } })).rejects.toThrow("Número não encontrado");
    expect(calls.some((call) => call.table === "whatsapp_accounts")).toBe(false);
  });
});
