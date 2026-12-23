import { afterEach, expect, mock, test } from "bun:test";

mock.module("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data) => data;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn) => { validate = fn; return chain; },
      handler: (fn) => ({ data }) => fn({ data: validate(data), context: { userId: "owner-test" } }),
    };
    return chain;
  },
}));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
mock.module("@/lib/instagram-conexao.server", () => ({
  obterCredencialInstagram: async (owner, reference) => {
    expect(owner).toBe("owner-test");
    return { pageId: reference.pageId, igId: reference.igId, username: "omniasyn", token: "server-token" };
  },
}));
mock.module("@/lib/assinatura-mensagem.server", () => ({ assinaturaDoRemetente: async () => "Ana - Vendas" }));
mock.module("@/lib/instagram-direct.server", () => ({
  estadosDirect: async () => ({ config: { automatico: false }, manuais: new Set(), respostasIa: new Set(), finalizadas: new Map(), falhas: new Map() }),
}));
const { listarDirectInstagram, enviarDirectInstagram } = await import("./instagram.functions");
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const conn = { pageId: "page-owner", igId: "ig-owner" };

test("usa o participante do cliente, nunca a própria conta com outro ID", async () => {
  globalThis.fetch = mock(async (url) => {
    if (!String(url).includes("/conversations?")) return Response.json({ username: "Omniasyn" });
    const fields = new URL(url).searchParams.get("fields");
    expect(fields).toContain("participants{id,username}");
    expect(fields).toContain("from{id,username}");
    return Response.json({ data: [{
      id: "conversation-a",
      participants: { data: [{ id: "owner-scoped", username: "omniasyn" }, { id: "participant-other", username: "cliente" }] },
      messages: { data: [
        { from: { id: "owner-scoped", username: "OMNIASYN" }, message: "Resposta", created_time: "2026-10-31T23:44:00Z" },
        { from: { id: "client-old", username: "cliente" }, message: "Anterior", created_time: "2026-10-31T23:40:00Z" },
        { from: { id: "client-igsid", username: "cliente" }, message: "Nova", created_time: "2026-10-31T23:43:00Z" },
      ] },
    }] });
  });
  const [conversation] = await listarDirectInstagram({ data: conn });
  expect(conversation.clienteId).toBe("participant-other");
  expect(conversation.msgs.find((m) => m.texto === "Resposta").de).toBe("humano");
  expect(conversation.msgs.find((m) => m.texto === "Nova").de).toBe("cliente");
});

test("identifica o participante de uma conversa mesmo quando a página de mensagens está vazia", async () => {
  globalThis.fetch = mock(async (url) => Response.json(String(url).includes("/conversations?")
    ? { data: [{ id: "conversation-a", participants: { data: [{ id: "unknown-participant" }] }, messages: { data: [] } }] }
    : { username: "omniasyn" }));
  const [conversation] = await listarDirectInstagram({ data: conn });
  expect(conversation.clienteId).toBe("unknown-participant");
});

test("não consulta novamente o perfil da empresa quando o usuário já está salvo", async () => {
  let chamadas = 0;
  globalThis.fetch = mock(async (url) => {
    chamadas++;
    expect(String(url)).toContain("/conversations?");
    return Response.json({ data: [] });
  });
  await listarDirectInstagram({ data: conn });
  expect(chamadas).toBe(1);
});

test("envia resposta ao IGSID com messaging_type RESPONSE", async () => {
  let body;
  globalThis.fetch = mock(async (url, init) => {
    expect(new URL(url).searchParams.get("access_token")).toBe("server-token");
    body = JSON.parse(init.body); return Response.json({ message_id: "message-test" });
  });
  await enviarDirectInstagram({ data: { ...conn, recipientId: "client-igsid", texto: " Olá " } });
  expect(body.recipient).toEqual({ id: "client-igsid" });
  expect(body.messaging_type).toBe("RESPONSE");
  // O nome de quem responde pelo painel vai na primeira linha.
  expect(body.message.text).toBe("Ana - Vendas\n\nOlá");
});