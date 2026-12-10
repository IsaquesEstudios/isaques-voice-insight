import { expect, test } from "bun:test";
import { assinaturaMensagem, comNomeNoTopoDirect } from "./assinatura-mensagem";

test("colaborador assina por padrão com nome e função", () => {
  expect(assinaturaMensagem({ principal: false, membroNome: "maria souza", membroFuncao: "vendas" })).toBe("Maria Souza - Vendas");
  expect(assinaturaMensagem({ principal: false, membroNome: "Maria", membroFuncao: null, assinar: true })).toBe("Maria");
});
test("colaborador com a opção desligada envia sem nome no topo", () => {
  expect(assinaturaMensagem({ principal: false, membroNome: "Maria", membroFuncao: "Vendas", assinar: false })).toBe("");
});
test("dono da conta assina com o nome da conta", () => {
  expect(assinaturaMensagem({ principal: true, nomeConta: " isaques estúdios " })).toBe("Isaques Estúdios");
  expect(assinaturaMensagem({ principal: true, nomeConta: "" })).toBe("");
});
test("no Direct o nome vai na primeira linha e é omitido se passar de 1000 caracteres", () => {
  expect(comNomeNoTopoDirect("Ana - Vendas", "Olá!")).toBe("Ana - Vendas\n\nOlá!");
  expect(comNomeNoTopoDirect("", "Olá!")).toBe("Olá!");
  const longo = "a".repeat(995);
  expect(comNomeNoTopoDirect("Ana - Vendas", longo)).toBe(longo);
});
