import { describe, it, expect } from "vitest";
import { DIAS_RETENCAO, LIMITE_ARMAZENAMENTO_BYTES, MODO_PADRAO, MODOS_OTIMIZACAO, normalizarModo, percentualUso, precisaAvisar } from "./armazenamento";

const MB = 1024 * 1024;

describe("armazenamento", () => {
  it("cada conta tem 250 MB", () => {
    expect(LIMITE_ARMAZENAMENTO_BYTES).toBe(250 * MB);
    expect(percentualUso(125 * MB)).toBe(50);
    expect(percentualUso(400 * MB)).toBe(100);
  });
  it("avisa a partir de 80% do limite", () => {
    expect(precisaAvisar(199 * MB)).toBe(false);
    expect(precisaAvisar(200 * MB)).toBe(true);
  });
  it("a limpeza padrão remove apenas imagens, após 120 dias", () => {
    expect(MODO_PADRAO).toBe("midias");
    expect(DIAS_RETENCAO).toBe(120);
    expect(normalizarModo(undefined)).toBe("midias");
    expect(normalizarModo("tudo")).toBe("tudo");
    expect(MODOS_OTIMIZACAO.map((m) => m.id)).toEqual(["midias", "textos", "tudo"]);
  });
});
