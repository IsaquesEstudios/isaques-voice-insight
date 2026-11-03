import { describe, expect, it } from "bun:test";
import { camposBasicos } from "./leads-ia.server";

describe("camposBasicos", () => {
  it("lê nome, e-mail e telefone dos dados capturados pela IA", () => {
    expect(camposBasicos({ "Nome completo": "Ana", "E-mail": "ana@x.com", Celular: "11999" })).toEqual({
      nome: "Ana", email: "ana@x.com", telefone: "11999",
    });
  });
  it("retorna nulo quando o atendente não pediu esses campos", () => {
    expect(camposBasicos({ Empresa: "ACME" })).toEqual({ nome: null, email: null, telefone: null });
  });
});
