import { expect, test } from "bun:test";
import { REAL } from "./voz-tarifas";
import { PRECO_VOZ, precoDaVoz, VOZES, vozDoAtendente } from "./vozes-atendente";

test("30 vozes do Gemini, sem repetir, dos dois gêneros", () => {
  expect(new Set(VOZES.map((v) => v.id)).size).toBe(30);
  expect(new Set(VOZES.map((v) => v.nome)).size).toBe(30);
  expect(VOZES.filter((v) => v.genero === "feminina").length).toBe(14);
});
test("o id é aceito pelo atendente (google/modelo:Voz)", () => {
  for (const v of VOZES) expect(v.id).toMatch(/^google\/[\w.-]+:[A-Z][a-z]+$/);
});
test("toda voz custa o mesmo", () => {
  expect(PRECO_VOZ / REAL).toBe(0.3);
  expect([precoDaVoz(VOZES[3].id), precoDaVoz("gradium/default:uCqxlQCKi8sPHwG2"), precoDaVoz(null)]).toEqual([PRECO_VOZ, PRECO_VOZ, PRECO_VOZ]);
});
test("voz vazia ou antiga vira a padrão", () => {
  for (const v of [null, undefined, "", "te", "xai/tts-1:ara"]) expect(vozDoAtendente(v).nome).toBe("Aoede");
  expect(vozDoAtendente(" google/gemini-live-1:Kore ").nome).toBe("Kore");
});
