import { expect, test } from "bun:test";
import { AVISO_ELEGIBILIDADE, explicarErroGrupo, telefoneConvite, pessoasDoGrupo, conviteNaJanela, linkConviteValido } from "./whatsapp-grupos";

test("recusa por elegibilidade explica a exigência de conta oficial", () => {
  const msg = explicarErroGrupo({ code: 100, message: "Unsupported post request. Object does not support this operation" });
  expect(msg).toContain("não liberou grupos para este número");
  expect(msg).toContain(AVISO_ELEGIBILIDADE);
  expect(msg).toContain("código 100");
});

test("autorização vencida pede para reconectar", () => {
  expect(explicarErroGrupo({ code: 190, message: "Error validating access token" })).toContain("Conecte o WhatsApp novamente");
});

test("outros erros mostram o motivo informado pela Meta", () => {
  expect(explicarErroGrupo({ code: 131000, message: "Something went wrong" })).toContain("Something went wrong (código 131000)");
});

test("pessoas podem ser informadas por número formatado, sem duplicar", () => {
  expect(telefoneConvite("+55 (11) 99999-1111")).toBe("5511999991111");
  expect(pessoasDoGrupo(["+55 (11) 99999-1111", "5511999991111"])).toEqual(["5511999991111"]);
  expect(() => telefoneConvite("123")).toThrow("código do país");
});

test("no máximo oito pessoas podem receber os convites iniciais", () => {
  expect(pessoasDoGrupo(Array.from({ length: 8 }, (_, i) => `551199999111${i}`))).toHaveLength(8);
  expect(() => pessoasDoGrupo(Array.from({ length: 9 }, (_, i) => `551199999111${i}`))).toThrow("8 pessoas");
});

test("convite por texto só sai dentro da janela de 24h da última entrada", () => {
  const agora = Date.parse("2026-12-19T18:00:00Z");
  expect(conviteNaJanela("2026-12-18T18:00:01Z", agora)).toBe(true);
  expect(conviteNaJanela("2026-12-18T18:00:00Z", agora)).toBe(false);
  expect(conviteNaJanela(null, agora)).toBe(false);
  expect(conviteNaJanela("2026-12-19T18:00:01Z", agora)).toBe(false);
});

test("convite só aceita o endereço oficial do WhatsApp", () => {
  expect(linkConviteValido("https://chat.whatsapp.com/Abc123")).toBe(true);
  expect(linkConviteValido("https://example.com/Abc123")).toBe(false);
  expect(linkConviteValido("https://chat.whatsapp.com.evil.com/Abc123")).toBe(false);
});
