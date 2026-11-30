import { describe, expect, test, spyOn } from "bun:test";
import { origemTikTokPermitida, validarEscoposTikTok } from "./tiktok-oauth";
import { cifrarTikTok, decifrarTikTok, trocarCodigoTikTok, ErroAutorizacaoTikTok } from "./tiktok.server";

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

describe("respostas reais da troca de código TikTok", () => {
  const params = { clientKey: "chave-ficticia", clientSecret: "segredo-ficticio", code: "codigo-ficticio", redirectUri: "https://painel.exemplo.com/api/public/tiktok/callback" };
  async function withResponse(body, status, check) {
    const mock = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
    try { await check(); } finally { mock.mockRestore(); }
  }
  test("preserva o token válido sem confundir HTTP 200 com recusa", async () => {
    const token = { access_token: "token-ficticio", refresh_token: "refresh-ficticio", open_id: "usuario-ficticio", scope: "user.info.basic", expires_in: 86400, refresh_expires_in: 31536000 };
    await withResponse(token, 200, async () => { expect(await trocarCodigoTikTok(params)).toEqual(token); });
  });
  test("identifica código recusado mesmo em HTTP 200 e mantém referência", async () => {
    await withResponse({ error: "invalid_grant", error_description: "code expired", log_id: "TEST123" }, 200, async () => {
      await expect(trocarCodigoTikTok(params)).rejects.toThrow("Motivo: invalid_grant. Referência TikTok: TEST123.");
    });
  });
  test("lê o motivo de credenciais inválidas antes de rejeitar HTTP 400", async () => {
    await withResponse({ error: "invalid_client" }, 400, async () => {
      await expect(trocarCodigoTikTok(params)).rejects.toThrow("chave e o segredo pertencem ao mesmo aplicativo Sandbox");
    });
  });
  test("identifica divergência de redirect_uri", async () => {
    await withResponse({ error: "invalid_request", error_description: "redirect_uri mismatch" }, 400, async () => {
      await expect(trocarCodigoTikTok(params)).rejects.toThrow("endereço de retorno não corresponde");
    });
  });
  test("não expõe descrições nem campos sensíveis retornados pelo provedor", async () => {
    await withResponse({ error: "unexpected", error_description: "segredo-ficticio", access_token: "token-ficticio", log_id: "https://invasor.com" }, 400, async () => {
      try { await trocarCodigoTikTok(params); throw new Error("Deveria recusar"); }
      catch (error) {
        expect(error).toBeInstanceOf(ErroAutorizacaoTikTok);
        expect(error.message).not.toContain("segredo-ficticio");
        expect(error.message).not.toContain("token-ficticio");
        expect(error.message).not.toContain("invasor.com");
      }
    });
  });
  test("não aceita resposta incompleta como uma conexão válida", async () => {
    await withResponse({ access_token: "token-ficticio" }, 200, async () => {
      await expect(trocarCodigoTikTok(params)).rejects.toBeInstanceOf(ErroAutorizacaoTikTok);
    });
  });
});