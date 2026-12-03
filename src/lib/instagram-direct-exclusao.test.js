import { expect, test } from "bun:test";
import { conversaDirectVisivel, lerExclusoesDirect, marcadorConversaDirect } from "./instagram-direct-exclusao";

test("excluir remove apenas a conversa escolhida e mantém a exclusão após nova leitura", () => {
  const conversa = { id: "conversa-1", msgs: [{ id: "mensagem-1" }] };
  const exclusoes = lerExclusoesDirect(JSON.stringify({ [conversa.id]: marcadorConversaDirect(conversa) }));
  expect(conversaDirectVisivel(conversa, exclusoes)).toBe(false);
  expect(conversaDirectVisivel({ id: "conversa-2", msgs: [{ id: "mensagem-2" }] }, exclusoes)).toBe(true);
});

test("uma nova mensagem faz a conversa voltar à lista", () => {
  expect(conversaDirectVisivel({ id: "conversa-1", msgs: [{ id: "nova-mensagem" }] }, { "conversa-1": "mensagem-anterior" })).toBe(true);
});

test("preferência inválida e conversa sem identificação da mensagem não escondem contatos", () => {
  expect(lerExclusoesDirect("inválido")).toEqual({});
  expect(lerExclusoesDirect('["mensagem"]')).toEqual({});
  expect(lerExclusoesDirect('{"a":123,"b":"mensagem"}')).toEqual({ b: "mensagem" });
  expect(conversaDirectVisivel({ id: "a", msgs: [] }, { a: "mensagem" })).toBe(true);
});
test("após excluir, uma nova mensagem volta sem o histórico anterior", async () => {
  const { mensagensVisiveisDirect } = await import("./instagram-direct-exclusao");
  const conversa = { id: "c", msgs: [{ id: "m1" }, { id: "m2" }, { id: "m3" }] };
  expect(mensagensVisiveisDirect(conversa, { c: "m2" })).toEqual([{ id: "m3" }]);
  expect(mensagensVisiveisDirect(conversa, { c: "m3" })).toBeNull();
  expect(mensagensVisiveisDirect(conversa, {})).toEqual(conversa.msgs);
});
