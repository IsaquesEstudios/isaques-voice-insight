import { describe, expect, test } from "vitest";
import { avaliarAcesso, CORTE_CONTAS_ANTIGAS, podeReceberCortesia, statusLibera } from "./acesso";

const agora = Date.parse("2027-01-01T00:00:00Z");
const paga = (extra = {}) => ({ status: "active", current_period_end: "2027-02-01T00:00:00Z", environment: "live", stripe_subscription_id: "sub_1", ...extra });
const cortesia = (extra = {}) => ({ status: "active", current_period_end: null, environment: "live", stripe_subscription_id: "cortesia:u1", ...extra });

describe("acesso ao painel", () => {
  test("quem paga tem acesso", () => {
    expect(avaliarAcesso([paga()], "live", agora)).toBe("pago");
    expect(avaliarAcesso([paga({ status: "trialing" })], "live", agora)).toBe("pago");
  });
  test("quem não paga não tem acesso", () => {
    expect(avaliarAcesso([], "live", agora)).toBeNull();
    expect(avaliarAcesso([paga({ status: "incomplete" })], "live", agora)).toBeNull();
    expect(avaliarAcesso([paga({ status: "active", current_period_end: "2026-12-01T00:00:00Z" })], "live", agora)).toBeNull();
  });
  test("cancelada vale só até o fim do período pago", () => {
    expect(statusLibera("canceled", "2027-01-10T00:00:00Z", agora)).toBe(true);
    expect(statusLibera("canceled", "2026-12-13T00:00:00Z", agora)).toBe(false);
    expect(statusLibera("canceled", null, agora)).toBe(false);
  });
  test("assinatura de teste não libera o ambiente real", () => {
    expect(avaliarAcesso([paga({ environment: "sandbox" })], "live", agora)).toBeNull();
  });
  test("cortesia registrada libera e cortesia revogada bloqueia", () => {
    expect(avaliarAcesso([cortesia()], "live", agora)).toBe("cortesia");
    expect(avaliarAcesso([cortesia({ status: "canceled" })], "live", agora)).toBeNull();
    expect(avaliarAcesso([cortesia(), paga()], "live", agora)).toBe("pago");
  });
  test("quem já assinou e cancelou perde a cortesia e não a recebe de volta", () => {
    const vencida = paga({ status: "canceled", current_period_end: "2026-12-13T00:00:00Z" });
    expect(podeReceberCortesia([vencida], "2026-10-13T20:14:42Z")).toBe(false);
    expect(avaliarAcesso([cortesia(), vencida], "live", agora)).toBeNull();
    expect(avaliarAcesso([cortesia(), paga({ status: "canceled", current_period_end: "2027-01-10T00:00:00Z" })], "live", agora)).toBe("pago");
    expect(avaliarAcesso([cortesia(), paga({ status: "incomplete" })], "live", agora)).toBe("cortesia");
  });
  test("só contas criadas até o corte recebem cortesia, e uma única vez", () => {
    expect(podeReceberCortesia([], "2026-10-13T20:14:42Z")).toBe(true);
    expect(podeReceberCortesia([paga({ status: "incomplete" })], CORTE_CONTAS_ANTIGAS)).toBe(true);
    expect(podeReceberCortesia([paga({ environment: "sandbox" })], CORTE_CONTAS_ANTIGAS)).toBe(true);
    expect(podeReceberCortesia([], "2026-12-16T16:10:01Z")).toBe(false);
    expect(podeReceberCortesia([], null)).toBe(false);
    expect(podeReceberCortesia([cortesia({ status: "canceled" })], "2026-10-13T20:14:42Z")).toBe(false);
  });
});
