import { expect, mock, test } from "bun:test";
let donoAgente = true;
let gravacao;
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (i) => i;
  const chain = { middleware: () => chain, inputValidator: (fn) => { validate = fn; return chain; },
    handler: (fn) => ({ data }) => fn({ data: validate(data), context: { userId: "owner", authUserId: "member" } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("./instagram-conexao.server", () => ({ obterCredencialInstagram: async (owner) => { expect(owner).toBe("owner"); return { pageId: "p", token: "test-token" }; } }));
let assinada = false;
mock.module("./instagram-direct.server", () => ({ assinarMensagensDirect: async (page, token) => { expect(page).toBe("p"); expect(token).toBe("test-token"); assinada = true; } }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: (tabela) => {
  const q = { select: () => q, eq: (campo, valor) => { if (campo === "user_id") expect(valor).toBe("owner"); return q; },
    update: (r) => { gravacao = r; return q; }, maybeSingle: async () => ({ data: tabela === "whatsapp_ai_agents" && !donoAgente ? null : { user_id: "owner", id: "agent" }, error: null }) };
  return q;
} } }));
const { salvarIaDirect } = await import("./instagram-direct.functions");
const conn = { pageId: "p", igId: "i", agentId: "c1a00000-0000-4000-8000-000000000001", automatico: true };
test("não ativa respostas automáticas sem escolher um assistente", async () => {
  await expect(salvarIaDirect({ data: { ...conn, agentId: null } })).rejects.toThrow("Selecione o assistente");
});
test("rejeita assistente de outra conta", async () => {
  donoAgente = false;
  await expect(salvarIaDirect({ data: conn })).rejects.toThrow("não pertence à sua conta");
  donoAgente = true;
});
test("salva ativação e assistente no Instagram do proprietário", async () => {
  await salvarIaDirect({ data: conn });
  expect(gravacao).toEqual({ ia_automatica: true, ia_agent_id: conn.agentId });
  expect(assinada).toBe(true);
});