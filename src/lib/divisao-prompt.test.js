import { describe, expect, it } from "vitest";
import { estimarCustoDivisao, preservarComportamentoDivisao } from "./divisao-prompt";
describe("estimarCustoDivisao", () => {
  it("prompt de 20 mil caracteres custa entre R$0,30 e R$2,50", () => {
    const r = estimarCustoDivisao(20000);
    expect(r.tokensEntrada).toBe(5800);
    expect(r.minimoReais).toBeGreaterThan(0.3);
    expect(r.maximoReais).toBeLessThan(2.5);
    expect(r.maximoReais).toBeGreaterThan(r.minimoReais);
  });
});

describe("preservarComportamentoDivisao", () => {
  const regras = [
    "Você é um atendente virtual, o seu nome é Jean.",
    "Você não pode fazer promessas.",
    "Você não pode buscar respostas fora desse conteúdo que eu te passei.",
  ];
  const entrada = {
    comportamento: regras.join("\n"),
    geral: "Cumprimente o cliente.",
    assuntos: [
      { nome: "Vendas", gatilhos: "comprar", instrucoes: "O produto custa R$ 250." },
      { nome: "Suporte", gatilhos: "ajuda", instrucoes: "Peça o número do pedido." },
    ],
  };
  for (const regra of regras) {
    it(`preserva a regra em todas as mentalidades: ${regra}`, () => {
      const r = preservarComportamentoDivisao(entrada);
      expect(r.geral).toContain(regra);
      expect(r.assuntos).toHaveLength(2);
      for (const a of r.assuntos) expect(a.instrucoes).toContain(regra);
    });
  }
  it("mantém informações específicas somente no respectivo setor", () => {
    const r = preservarComportamentoDivisao(entrada);
    expect(r.assuntos[0].instrucoes).toContain("O produto custa R$ 250.");
    expect(r.assuntos[0].instrucoes).not.toContain("Peça o número do pedido.");
    expect(r.assuntos[1].instrucoes).toContain("Peça o número do pedido.");
    expect(r.assuntos[1].instrucoes).not.toContain("O produto custa R$ 250.");
    expect(r.geral).not.toContain("O produto custa R$ 250.");
  });
  it("recusa resultados sem classificação de comportamento", () => {
    expect(() => preservarComportamentoDivisao({ geral: entrada.geral, assuntos: entrada.assuntos })).toThrow();
  });
  it("recusa excesso de tamanho sem cortar regras ou conteúdo", () => {
    expect(() => preservarComportamentoDivisao({ ...entrada, comportamento: "x".repeat(20000) })).toThrow();
  });
});
