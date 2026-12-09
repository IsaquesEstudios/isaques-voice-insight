import { afterEach, expect, it, vi } from "vitest";
import { enviarConviteMeta, modeloConvite } from "./equipe-convite.server";
afterEach(() => vi.unstubAllGlobals());
it("não envia convite WhatsApp enquanto o template está pendente", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ name: "omniasyn_convite_equipe", language: "pt_BR", status: "PENDING" }] })));
  vi.stubGlobal("fetch", fetchMock);
  await expect(enviarConviteMeta("token-teste", "numero", "conta", "5511999999999", "Maria", "https://app.omniasyn.com/reset-password#teste")).rejects.toThrow("aprovado");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it("envia o link ao número do colaborador somente com template aprovado", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ name: "omniasyn_convite_equipe", language: "pt_BR", status: "APPROVED" }] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: "wamid.teste" }] })));
  vi.stubGlobal("fetch", fetchMock);
  expect(await enviarConviteMeta("token-teste", "numero", "conta", "5511999999999", "Maria", "https://app.omniasyn.com/reset-password#teste")).toBe("wamid.teste");
  const chamada = fetchMock.mock.calls[1];
  expect(chamada?.[0]).toBe("https://graph.facebook.com/v26.0/numero/messages");
  const payload = JSON.parse(chamada?.[1].body ?? "{}");
  expect(payload.to).toBe("5511999999999");
  expect(payload.template.name).toBe("omniasyn_convite_equipe");
  expect(payload.template.components[0].parameters[1].text).toBe("https://app.omniasyn.com/reset-password#teste");
});
it("cria o template com exemplos antes de liberar o envio", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ status: "PENDING" })));
  vi.stubGlobal("fetch", fetchMock);
  expect(await modeloConvite("token-teste", "conta", true)).toBe("PENDING");
  const payload = JSON.parse(fetchMock.mock.calls[1]?.[1].body ?? "{}");
  expect(payload.category).toBe("UTILITY");
  expect(payload.components[0].example.body_text[0]).toHaveLength(2);
});
it("corrige no lugar o template rejeitado com o texto antigo", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "tpl1", name: "omniasyn_convite_equipe", language: "pt_BR", status: "REJECTED", components: [{ type: "BODY", text: "texto antigo com senha" }] }] })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ success: true })));
  vi.stubGlobal("fetch", fetchMock);
  expect(await modeloConvite("token-teste", "conta", true)).toBe("PENDING");
  expect(String(fetchMock.mock.calls[1]?.[0])).toMatch(/\/tpl1$/);
  const texto = JSON.parse(fetchMock.mock.calls[1]?.[1].body ?? "{}").components[0].text;
  expect(texto).toContain("{{2}}");
  expect(texto).not.toMatch(/senha|compartilhe/i);
});
