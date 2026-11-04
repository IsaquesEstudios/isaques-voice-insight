import { describe, it, expect } from "vitest";
import { dentroDaJanelaDe24h, horarioRetorno, janelaDe24hAberta } from "./retorno-ausencia";

// Horários em Brasília (-03:00)
describe("horarioRetorno", () => {
  it("dentro do horário comercial envia na hora calculada", () => {
    expect(horarioRetorno(new Date("2026-11-04T11:00:00-03:00"), 3).toISOString()).toBe(new Date("2026-11-04T14:00:00-03:00").toISOString());
  });
  it("se cair de madrugada espera as 9h", () => {
    expect(horarioRetorno(new Date("2026-11-04T23:00:00-03:00"), 3).toISOString()).toBe(new Date("2026-11-05T09:00:00-03:00").toISOString());
  });
  it("se cair depois das 18h vai para as 9h do dia seguinte", () => {
    expect(horarioRetorno(new Date("2026-11-04T16:00:00-03:00"), 3).toISOString()).toBe(new Date("2026-11-05T09:00:00-03:00").toISOString());
  });
});
