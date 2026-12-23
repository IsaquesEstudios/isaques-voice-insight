import { expect, mock, test } from "bun:test";
let naoLidas = 2;
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  const chain = { middleware: () => chain, handler: (fn) => () => fn({ context: { userId: "owner" } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: (table) => {
  let unreadFilter = false;
  let head = false;
  const q = {
    select: (_columns, options) => { head = Boolean(options?.head); return q; },
    eq: () => q, gte: () => q, limit: () => q, in: () => q,
    gt: (column, value) => { expect(column).toBe("nao_lidas"); expect(value).toBe(0); unreadFilter = true; return q; },
    then: (resolve) => Promise.resolve(head ? { count: 0, error: null }
      : { data: table === "whatsapp_ai_runs" ? [{ inbound_message_id: "message", conversation_id: "conversation" }]
        : unreadFilter && naoLidas === 0 ? [] : [{ id: "conversation", contato_nome: "Cliente", contato_wa_id: "123" }] }).then(resolve),
  };
  return q;
} } }));
const { avisosRecuperacao } = await import("./recuperacao.functions");
test("aviso de mensagem desaparece após abrir e zerar as não lidas, inclusive em outra sessão", async () => {
  expect((await avisosRecuperacao()).falhas).toHaveLength(1);
  naoLidas = 0;
  expect((await avisosRecuperacao()).falhas).toHaveLength(0);
});