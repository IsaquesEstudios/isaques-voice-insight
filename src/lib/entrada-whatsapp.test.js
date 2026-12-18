import { describe, expect, test } from "bun:test";
import { textoDaEntrada, manualExpirado, controlePainel, celularPodePausar } from "./entrada-whatsapp";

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
  test("pausa pelo celular só expira após 24 horas sem resposta da equipe", () => {
    const agora = Date.parse("2026-11-25T12:00:00Z");
    expect(manualExpirado("2026-11-24T11:59:00Z", agora)).toBe(true);
    expect(manualExpirado("2026-11-25T05:59:00Z", agora)).toBe(false);
    expect(manualExpirado("2026-11-24T13:00:00Z", agora)).toBe(false);
  });
});

describe("pausa da IA pelo painel", () => {
  test("desativar pelo painel remove a marca de celular e de transferência", () => {
    expect(controlePainel(true)).toEqual({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: null });
    expect(controlePainel(false)).toEqual({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
  });
  test("mensagem pelo celular não transforma pausa existente em temporária", () => {
    expect(celularPodePausar({ manual_takeover: true })).toBe(false);
    expect(celularPodePausar({ manual_takeover: false })).toBe(true);
    expect(celularPodePausar(null)).toBe(true);
  });
});
