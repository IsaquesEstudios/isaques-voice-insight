import { expect, mock, test } from "bun:test";
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (x) => x;
  const chain = { middleware: () => chain, inputValidator: (fn) => { validate = fn; return chain; },
    handler: (fn) => ({ data }) => fn({ data: validate(data), context: { userId: "owner" } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
const operations = [];
const row = { id: "conversation", user_id: "owner", nao_lidas: 4 };
const query = { update: (value) => { operations.push(["update", value]); return query; },
  eq: (key, value) => { operations.push([key, value]); return query; },
  gt: () => { row.nao_lidas = 0; return Promise.resolve({ error: null }); } };
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: () => query } }));
const { marcarConversaLida } = await import("./whatsapp.functions");
test("abrir conversa zera o contador somente na conversa e conta autenticadas", async () => {
  await marcarConversaLida({ data: { conversaId: "conversation" } });
  expect(row.nao_lidas).toBe(0);
  expect(operations).toContainEqual(["update", { nao_lidas: 0 }]);
  expect(operations).toContainEqual(["id", "conversation"]);
  expect(operations).toContainEqual(["user_id", "owner"]);
});