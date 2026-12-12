import { expect, test } from "bun:test";
import { normalizarTemperatura, promptUnificado } from "./assistente-config";

test("reúne todos os assuntos e a regra de transferência sem perder instruções", () => {
  const prompt = promptUnificado({ knowledge: "Você é Ana.", quando_redirecionar: "Ao pedir desconto, transfira.", assuntos: [
    { nome: "Vendas", gatilhos: "preço", instrucoes: "O preço é R$ 250.\nNão prometa descontos." },
    { nome: "Suporte", gatilhos: "erro", instrucoes: "Peça o número do pedido." },
  ] });
  expect(prompt).toContain("Você é Ana.");
  expect(prompt).toContain("O preço é R$ 250.\nNão prometa descontos.");
  expect(prompt).toContain("Peça o número do pedido.");
  expect(prompt).toContain("Ao pedir desconto, transfira.");
});

test("um prompt já unificado não ganha conteúdo duplicado ao reabrir", () => {
  const knowledge = "Você é Ana.\n\nAo pedir desconto, transfira.";
  expect(promptUnificado({ knowledge, assuntos: [], quando_redirecionar: "" })).toBe(knowledge);
});

test("temperatura preserva os valores entre zero e um e assume 0,7 quando ausente", () => {
  expect(normalizarTemperatura(0)).toBe(0);
  expect(normalizarTemperatura(0.2)).toBe(0.2);
  expect(normalizarTemperatura(1)).toBe(1);
  expect(normalizarTemperatura(undefined)).toBe(0.7);
  expect(normalizarTemperatura(-1)).toBe(0.7);
  expect(normalizarTemperatura(2)).toBe(0.7);
  expect(normalizarTemperatura(NaN)).toBe(0.7);
});