import { describe, expect, test } from "bun:test";
import { deveRecuperar, segundaFalha, erroBloqueante } from "./recuperacao-regras";

const agora = Date.parse("2026-11-25T12:00:00Z");
const base = { agora, entradaEm: "2026-11-25T11:50:00Z", temAgente: true, temChave: true };

describe("verificação de conversas sem resposta", () => {
  test("recupera mensagem do cliente sem resposta há 10 minutos", () => {
    expect(deveRecuperar(base).ok).toBe(true);
  });
  test("espera 2 minutos antes de agir", () => {
    expect(deveRecuperar({ ...base, entradaEm: "2026-11-25T11:59:00Z" }).ok).toBe(false);
  });
  test("ignora mensagem com mais de 24h", () => {
    expect(deveRecuperar({ ...base, entradaEm: "2026-11-24T11:00:00Z" }).ok).toBe(false);
  });
  test("skipped e failed contam como não respondidos", () => {
    expect(deveRecuperar({ ...base, run: { status: "skipped" } }).ok).toBe(true);
    expect(deveRecuperar({ ...base, run: { status: "failed" } }).ok).toBe(true);
  });
  test("respondida não é recuperada", () => {
    expect(deveRecuperar({ ...base, run: { status: "completed" } }).ok).toBe(false);
  });
  test("processing recente bloqueia, travado há mais de 5 min não", () => {
    expect(deveRecuperar({ ...base, run: { status: "processing", updatedAt: "2026-11-25T11:57:00Z" } }).ok).toBe(false);
    expect(deveRecuperar({ ...base, run: { status: "processing", updatedAt: "2026-11-25T11:50:00Z" } }).ok).toBe(true);
  });
  test("IA pausada só responde depois do silêncio de 12h", () => {
    expect(deveRecuperar({ ...base, controle: { manual: true } }).ok).toBe(false);
    expect(deveRecuperar({ ...base, controle: { manual: true }, silencioCumprido: true }).ok).toBe(true);
    expect(deveRecuperar({ ...base, controle: { manual: false } }).ok).toBe(true);
  });
  test("fluxo ativo não responde", () => {
    expect(deveRecuperar({ ...base, fluxoAtivo: true }).ok).toBe(false);
  });
  test("sem assistente ou chave não responde", () => {
    expect(deveRecuperar({ ...base, temChave: false }).ok).toBe(false);
  });
  test("segunda falha e erro de crédito são detectados", () => {
    expect(segundaFalha({ status: "failed", errorMessage: "[recuperacao] 503" })).toBe(true);
    expect(segundaFalha({ status: "failed", errorMessage: "503" })).toBe(false);
    expect(erroBloqueante("Cota excedida no Gemini")).toBe(true);
  });
});
