import { it, expect } from "vitest";
import { descreverEventoDirect, entradaAutomatizavel, descreverMensagemGraph } from "./instagram-eventos";

const agora = Date.now();
const base = { sender: { id: "1" }, recipient: { id: "2" }, timestamp: agora - 1000 };

it("resposta a story é respondida pela IA com contexto", () => {
  const e = { ...base, message: { mid: "m1", text: "Quanto custa?", reply_to: { story: { url: "u", id: "s" } } } };
  expect(descreverEventoDirect(e)?.texto).toBe("[Respondeu ao seu story]\nQuanto custa?");
  expect(entradaAutomatizavel(e, agora)).toBe(true);
});
it("menção em story e mídia sem texto também abrem atendimento", () => {
  expect(entradaAutomatizavel({ ...base, message: { mid: "m2", attachments: [{ type: "story_mention" }] } }, agora)).toBe(true);
  expect(descreverEventoDirect({ ...base, message: { mid: "m3", attachments: [{ type: "audio" }] } })?.texto).toBe("[Enviou um áudio]");
});
it("botões (postback) viram o texto do botão", () => {
  expect(descreverEventoDirect({ ...base, postback: { mid: "p1", title: "Ver preços" } })).toEqual({ mid: "p1", texto: "Ver preços" });
});
it("reação, leitura, mensagem apagada e eco não disparam IA", () => {
  expect(entradaAutomatizavel({ ...base }, agora)).toBe(false);
  expect(entradaAutomatizavel({ ...base, message: { mid: "m4", text: "oi", is_deleted: true } }, agora)).toBe(false);
  expect(entradaAutomatizavel({ ...base, message: { mid: "m5", text: "oi", is_echo: true } }, agora)).toBe(false);
});
it("fora da janela de 24h não responde", () => {
  expect(entradaAutomatizavel({ ...base, timestamp: agora - 25 * 3600_000, message: { mid: "m6", text: "oi" } }, agora)).toBe(false);
});
it("mensagens lidas da Graph API mostram o tipo", () => {
  expect(descreverMensagemGraph({ story: { reply_to: {} }, message: "oi" })).toBe("[Respondeu ao seu story]\noi");
  expect(descreverMensagemGraph({ attachments: { data: [{ image_data: {} }] } })).toBe("[Enviou uma imagem]");
});
