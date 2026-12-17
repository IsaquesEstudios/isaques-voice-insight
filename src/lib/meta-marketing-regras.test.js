import { describe, it, expect } from "vitest";
import { validarEstadoMarketing, RETORNO_META_ADS, erroMarketing, mensagemErroMarketing } from "./meta-marketing-regras";
describe("autorização de anúncios", () => {
  const agora = 1000000;
  const estado = { userId: "titular", expira: agora + 600000, redirectUri: RETORNO_META_ADS };
  it("aceita o retorno válido do próprio titular", () => expect(() => validarEstadoMarketing(estado, "titular", agora)).not.toThrow());
  it("recusa outra conta", () => expect(() => validarEstadoMarketing(estado, "outra", agora)).toThrow());
  it("recusa retorno expirado", () => expect(() => validarEstadoMarketing(estado, "titular", agora + 600001)).toThrow());
  it("recusa outro endereço de retorno", () => expect(() => validarEstadoMarketing({ ...estado, redirectUri: "https://outro.example" }, "titular", agora)).toThrow());
  it("explica autorização revogada, falta de permissão e limite", () => {
    expect(erroMarketing(190)).toContain("revogada");
    expect(erroMarketing(200)).toContain("permissões");
    expect(erroMarketing(4)).toContain("limitou");
  });
});

it("explica sessão indisponível em português", () => { expect(mensagemErroMarketing(new Error("Unauthorized: No authorization header provided"))).toContain("Entre novamente"); });
