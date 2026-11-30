import { describe, expect, test } from "bun:test";
import { origemTikTokPermitida, validarEscoposTikTok } from "./tiktok-oauth";
import { cifrarTikTok, decifrarTikTok } from "./tiktok.server";

describe("TikTok direto e transferível", () => {
  test("aceita nova hospedagem configurada, sem exigir Lovable", () => {
    expect(origemTikTokPermitida("https://painel.exemplo.com", "https://painel.exemplo.com/api/public/tiktok/callback")).toBe(true);
    expect(origemTikTokPermitida("https://invasor.com", "https://painel.exemplo.com/api/public/tiktok/callback")).toBe(false);
  });
  test("rejeita permissões arbitrárias e inclui a identidade básica", () => {
    expect(validarEscoposTikTok(["video.list"])).toEqual(["user.info.basic", "video.list"]);
    expect(() => validarEscoposTikTok(["permissao.inventada"])).toThrow();
    expect(() => validarEscoposTikTok(["im.direct_messages"])).toThrow();
  });
  test("usa o escopo de colaboração exibido no portal do TikTok", () => {
    expect(validarEscoposTikTok(["video.collab"])).toEqual(["user.info.basic", "video.collab"]);
    expect(validarEscoposTikTok(["video.collaboration"])).toEqual(["user.info.basic", "video.collab"]);
  });
  test("tokens cifrados continuam legíveis com a mesma chave em outra hospedagem", () => {
    const fixture = "token-ficticio-de-teste";
    const cipher = cifrarTikTok(fixture, "chave-ficticia-de-teste-sem-credenciais");
    expect(cipher).not.toContain(fixture);
    expect(decifrarTikTok(cipher, "chave-ficticia-de-teste-sem-credenciais")).toBe(fixture);
    expect(() => decifrarTikTok(cipher, "outra-chave-ficticia")).toThrow();
  });
});