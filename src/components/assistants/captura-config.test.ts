import { describe, test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { camposCapturaParaSalvar } from "./captura-config";

describe("captura opcional por assistente", () => {
  test("desativar não envia campos para a extração", () => {
    deepStrictEqual(camposCapturaParaSalvar(false, ["Nome", "Cidade"]), []);
  });
  test("ativar preserva os campos cadastrados", () => {
    deepStrictEqual(camposCapturaParaSalvar(true, ["Nome", "Cidade"]), ["Nome", "Cidade"]);
  });
  test("não modifica o rascunho ao desativar", () => {
    const campos = ["Nome", "Cidade"];
    camposCapturaParaSalvar(false, campos);
    deepStrictEqual(campos, ["Nome", "Cidade"]);
  });
});