import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { REAL } from "./voz-tarifas";
import { GRUPOS_VOZ, precoDaVoz, VOZ_PADRAO, VOZES, vozDoAtendente } from "./vozes-atendente";

test("29 vozes, sem repetir, cada uma com amostra", () => {
  expect(VOZES.length).toBe(29);
  expect(new Set(VOZES.map((v) => v.id)).size).toBe(29);
  expect(new Set(VOZES.map((v) => v.amostra)).size).toBe(29);
  for (const v of VOZES) expect(existsSync(`${import.meta.dir}/../../public${v.amostra}`)).toBe(true);
});
test("o id é aceito pelo atendente (marca/modelo:voz)", () => {
  for (const v of VOZES) expect(v.id).toMatch(/^[\p{L}\p{N}_.-]+\/[\p{L}\p{N}_.-]+:[\p{L}\p{N}_.-]+$/u);
});
test("preço por grupo", () => {
  expect(Object.values(GRUPOS_VOZ).map((g) => g.preco / REAL)).toEqual([0.3, 0.35, 0.45]);
  const conta = (g) => VOZES.filter((v) => v.grupo === g).length;
  expect([conta("economica"), conta("intermediaria"), conta("premium")]).toEqual([6, 2, 21]);
  const preco = (id) => precoDaVoz(id) / REAL;
  expect([preco("xai/tts-1:ara"), preco("inworld/inworld-tts-2-flash:Heitor"), preco("inworld/inworld-tts-2:Heitor"), preco("rime/coda:rio"), preco(VOZ_PADRAO)]).toEqual([0.3, 0.3, 0.35, 0.45, 0.45]);
});
test("voz vazia ou fora da lista vira a padrão", () => {
  for (const v of [null, undefined, "", "te", "xai/tts-1:inexistente"]) expect(vozDoAtendente(v).nome).toBe("Bianca");
  expect(vozDoAtendente(" xai/tts-1:ara ").nome).toBe("Ara");
});
