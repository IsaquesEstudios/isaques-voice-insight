import { expect, mock, test } from "bun:test";
let runs = [], falhaBanco = false;
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: (table) => {
  const q = { select: () => q, eq: (key, value) => { if (key === "user_id") expect(value).toBe("owner"); if (key === "ig_id") expect(value).toBe("ig"); return q; },
    in: () => q, order: () => q, limit: () => q,
    maybeSingle: async () => ({ data: { ia_automatica: true, ia_agent_id: "agent" }, error: null }),
    then: (resolve) => Promise.resolve({ data: table === "instagram_direct_ai_runs" ? runs : [], error: falhaBanco ? { code: "failed" } : null }).then(resolve),
  }; return q;
} } }));
const { estadosDirect } = await import("./instagram-direct.server");
test("última falha fica disponível para o dono e é limpa por uma tentativa posterior bem-sucedida", async () => {
  runs = [{ igsid: "client", status: "failed_ai", created_at: "2026-12-01T13:00:00Z" }];
  expect((await estadosDirect("owner", "ig", ["client"])).falhas.has("client")).toBe(true);
  runs.unshift({ igsid: "client", status: "sent", reply_id: "reply", created_at: "2026-12-01T13:01:00Z" });
  const state = await estadosDirect("owner", "ig", ["client"]);
  expect(state.falhas.has("client")).toBe(false);
  expect(state.respostasIa.has("reply")).toBe(true);
});
test("falha na leitura do estado não é apresentada como atendimento saudável", async () => {
  falhaBanco = true;
  await expect(estadosDirect("owner", "ig", ["client"])).rejects.toThrow();
  falhaBanco = false;
});