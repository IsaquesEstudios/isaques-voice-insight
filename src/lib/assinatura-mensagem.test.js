import { expect, test } from "bun:test";
import { assinaturaMensagem } from "./assinatura-mensagem";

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
