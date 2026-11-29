import { expect, mock, test } from "bun:test";
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: {} }));
const { entradaAutomatizavel } = await import("./instagram-direct-ai.server");
const agora = Date.parse("2026-11-29T13:00:00Z");
const evento = { sender: { id: "123" }, recipient: { id: "456" }, timestamp: agora - 1000, message: { mid: "m1", text: "Olá" } };

test("IA só responde a texto novo recebido dentro da janela de 24h", () => {
  expect(entradaAutomatizavel(evento, agora)).toBe(true);
  expect(entradaAutomatizavel({ ...evento, timestamp: agora - 24 * 60 * 60 * 1000 }, agora)).toBe(false);
  expect(entradaAutomatizavel({ ...evento, timestamp: agora + 1000 }, agora)).toBe(false);
});
test("não automatiza ecos, mensagens apagadas ou anexos sem texto", () => {
  expect(entradaAutomatizavel({ ...evento, message: { ...evento.message, is_echo: true } }, agora)).toBe(false);
  expect(entradaAutomatizavel({ ...evento, message: { ...evento.message, is_deleted: true } }, agora)).toBe(false);
  expect(entradaAutomatizavel({ ...evento, message: { mid: "m1" } }, agora)).toBe(false);
});