import { describe, expect, test } from "bun:test";
import { textoDaEntrada, manualExpirado } from "./entrada-whatsapp";

describe("entrada whatsapp", () => {
  test("resposta citada mantém o texto", () => {
    expect(textoDaEntrada({ type: "text", text: { body: "8100,00" }, context: { id: "wamid.x" } })).toBe("8100,00");
  });
  test("botão de resposta vira texto", () => {
    expect(textoDaEntrada({ type: "interactive", interactive: { type: "button_reply", button_reply: { title: "Sim" } } })).toBe("Sim");
  });
  test("botão de modelo vira texto", () => {
    expect(textoDaEntrada({ type: "button", button: { text: "Quero saber mais" } })).toBe("Quero saber mais");
  });
  test("modo manual do celular expira após 6 horas", () => {
    const agora = Date.parse("2026-11-25T12:00:00Z");
    expect(manualExpirado("2026-11-25T05:59:00Z", agora)).toBe(true);
    expect(manualExpirado("2026-11-25T07:00:00Z", agora)).toBe(false);
  });
});
