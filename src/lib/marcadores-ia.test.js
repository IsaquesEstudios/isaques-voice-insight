import { describe, it, expect } from "vitest";
import { lerMarcadores, pediuHumano } from "./marcadores-ia";

describe("marcadores da IA", () => {
  it("aceita colchete simples no redirecionamento", () => {
    expect(lerMarcadores("[REDIRECIONAR: frase incompleta]").redirecionar).toBe("frase incompleta");
  });
  it("aceita colchete duplo", () => {
    expect(lerMarcadores("[[REDIRECIONAR: reforma]]").redirecionar).toBe("reforma");
  });
  it("detecta conclusão com colchete simples e limpa o texto", () => {
    const r = lerMarcadores("Perfeito! Um consultor vai falar com você.\n[CONCLUIDO]");
    expect(r.concluido).toBe(true);
    expect(r.limpo).toBe("Perfeito! Um consultor vai falar com você.");
  });
  it("nunca deixa marcador no texto enviado", () => {
    expect(lerMarcadores("Olá [[CONCLUÍDO]] tudo [REDIRECIONAR: x]").limpo).not.toMatch(/\[/);
  });
});

describe("pedido de humano", () => {
  it("reconhece pedidos diretos", () => {
    expect(pediuHumano("quero falar com um atendente")).toBe(true);
    expect(pediuHumano("atendente")).toBe(true);
    expect(pediuHumano("me passa pra uma pessoa por favor")).toBe(true);
  });
  it("não confunde mensagens comuns", () => {
    expect(pediuHumano("quero financiar 200 mil")).toBe(false);
    expect(pediuHumano("não quero falar com atendente")).toBe(false);
  });
});

it("frases comuns com 'pessoa' não pedem atendente", () => {
  expect(pediuHumano("Quero um quarto para uma pessoa")).toBe(false);
  expect(pediuHumano("Tem plano para uma pessoa?")).toBe(false);
  expect(pediuHumano("Quero falar com uma pessoa")).toBe(true);
});
