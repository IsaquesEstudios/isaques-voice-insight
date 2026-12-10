import { expect, test } from "bun:test";
import { AUDIO_NAO_OUVIDO, audiosDaConversa, paraMensagensOpenAi } from "./openai-reserva";

const conversa = [
  { role: "user", parts: [{ text: "Oi, quero um orçamento" }] },
  { role: "model", parts: [{ text: "Claro! Qual serviço?" }] },
  { role: "user", parts: [{ text: "[O cliente enviou este áudio.]" }, { inline_data: { mime_type: "audio/ogg; codecs=opus", data: "QUJD" } }, { text: "Orientação: não cumprimente de novo." }] },
];

test("a IA reserva recebe o mesmo prompt, histórico e orientação do Gemini", () => {
  const mensagens = paraMensagensOpenAi("Você é a Ana.", conversa, { "2:1": "quero pintar a casa" });
  expect(mensagens[0]).toEqual({ role: "system", content: "Você é a Ana." });
  expect(mensagens[1]).toEqual({ role: "user", content: [{ type: "text", text: "Oi, quero um orçamento" }] });
  expect(mensagens[2]).toEqual({ role: "assistant", content: "Claro! Qual serviço?" });
  expect(mensagens[3].content.map((p) => p.text)).toEqual([
    "[O cliente enviou este áudio.]",
    "Transcrição do áudio do cliente: quero pintar a casa",
    "Orientação: não cumprimente de novo.",
  ]);
});

test("áudio sem transcrição vira pedido para o cliente escrever", () => {
  const mensagens = paraMensagensOpenAi("x", conversa);
  expect(mensagens[3].content[1]).toEqual({ type: "text", text: AUDIO_NAO_OUVIDO });
  expect(audiosDaConversa(conversa)).toEqual([{ chave: "2:1", mimeType: "audio/ogg; codecs=opus", data: "QUJD" }]);
});

test("imagem do cliente segue para a IA reserva como imagem", () => {
  const mensagens = paraMensagensOpenAi("x", [{ role: "user", parts: [{ inline_data: { mime_type: "image/jpeg", data: "QUJD" } }] }]);
  expect(mensagens[1].content).toEqual([{ type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } }]);
});
