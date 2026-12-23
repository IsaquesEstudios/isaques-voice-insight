import { describe, it, expect } from "vitest";
import { dentroDaJanelaDe24h, horarioRetorno, janelaDe24hAberta, proximoRetorno } from "./retorno-ausencia";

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

// A Meta recusa mensagens fora das 24h contadas da última mensagem do cliente.
describe("janela de 24h", () => {
  const cliente = "2026-11-04T10:00:00-03:00"; // janela fecha às 10h de 05/11

  it("envia quando ainda falta tempo de janela", () => {
    expect(
      dentroDaJanelaDe24h(cliente, Date.parse("2026-11-05T09:00:00-03:00"), Date.parse("2026-11-05T08:00:00-03:00")),
    ).toBe(true);
  });

  it("não envia depois que as 24h passaram", () => {
    const agora = Date.parse("2026-11-05T11:00:00-03:00");
    expect(dentroDaJanelaDe24h(cliente, agora, agora)).toBe(false);
    expect(janelaDe24hAberta(cliente, agora)).toBe(false);
  });

  it("não envia um horário que só cairia depois do fim da janela", () => {
    expect(
      dentroDaJanelaDe24h(cliente, Date.parse("2026-11-05T11:00:00-03:00"), Date.parse("2026-11-05T08:00:00-03:00")),
    ).toBe(false);
  });

  it("não envia nos últimos minutos antes do fechamento", () => {
    expect(janelaDe24hAberta(cliente, Date.parse("2026-11-05T09:59:00-03:00"))).toBe(false);
  });

  it("retorno de 6h marcado 20h depois da última mensagem do cliente não é tentado", () => {
    const referencia = new Date("2026-11-05T06:00:00-03:00");
    expect(
      dentroDaJanelaDe24h(cliente, horarioRetorno(referencia, 6).getTime(), Date.parse("2026-11-05T06:10:00-03:00")),
    ).toBe(false);
  });
});

describe("proximoRetorno", () => {
  const ref = new Date("2026-12-21T19:00:00-03:00");
  const as = (h) => new Date(`2026-12-22T${h}:00-03:00`).getTime();
  it("os da noite viram um só às 9h, e os menores não voltam", () => {
    expect(proximoRetorno([1, 2, 3], [], ref, as("09:01"))).toBe(3);
    expect(proximoRetorno([1, 2, 3], [3], ref, as("09:02"))).toBeUndefined();
  });
  it("durante o dia segue um de cada vez", () => {
    const dia = new Date("2026-12-22T10:00:00-03:00");
    expect(proximoRetorno([1, 3], [], dia, as("11:01"))).toBe(1);
    expect(proximoRetorno([1, 3], [1], dia, as("11:02"))).toBe(3);
  });
});
