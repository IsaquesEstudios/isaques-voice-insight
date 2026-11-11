import { describe, expect, it } from "vitest";
import { estimarCustoDivisao } from "./divisao-prompt";
describe("estimarCustoDivisao", () => {
  it("prompt de 20 mil caracteres custa entre R$0,30 e R$2,50", () => {
    const r = estimarCustoDivisao(20000);
    expect(r.tokensEntrada).toBe(5800);
    expect(r.minimoReais).toBeGreaterThan(0.3);
    expect(r.maximoReais).toBeLessThan(2.5);
    expect(r.maximoReais).toBeGreaterThan(r.minimoReais);
  });
});
