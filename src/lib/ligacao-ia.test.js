import { expect, test } from "bun:test";
import { REAL } from "./voz-tarifas";
import { adicionalVoz, lerResultadoIa, ligacaoIaSchema, MODELOS_LIGACAO, preencherNome } from "./ligacao-ia";

const BASE = { telefone_destino: "+5511999998888", id_configuracao_sip: "l1", objetivo: "Confirmar a consulta.", saudacao: "Oi, sou a assistente virtual.", voz_id: "xai/tts-1:ara" };
test("adicional por grupo de voz", () => {
  expect(["xai/tts-1:ara", "inworld/inworld-tts-2:Heitor", "rime/coda:rio", ""].map((v) => adicionalVoz(v) / REAL)).toEqual([0.2, 0.25, 0.35, 0.35]);
});
test("objetivo e primeira fala são obrigatórios; voz precisa ser da lista", () => {
  expect(ligacaoIaSchema.safeParse(BASE).success).toBe(true);
  for (const m of [{ objetivo: "  " }, { saudacao: "" }, { voz_id: "te" }, { telefone_destino: "119" }, { velocidade: "turbo" }, { transferencia: "123" }])
    expect(ligacaoIaSchema.safeParse({ ...BASE, ...m }).success).toBe(false);
});
test("[nome] vira o nome; sem nome, a frase continua natural", () => {
  expect(preencherNome("Oi, [nome]! Tudo bem?", "Ana")).toBe("Oi, Ana! Tudo bem?");
  expect(preencherNome("Oi, [Nome]! Tudo bem?", "")).toBe("Oi! Tudo bem?");
  expect(preencherNome("Confirmar com [nome] a consulta.", "")).toBe("Confirmar com a pessoa a consulta.");
});
test("lê o resultado gravado pelo atendente e ignora o resto", () => {
  expect(lerResultadoIa('{"resultado":"cumprido","resumo":"Confirmou."}')).toEqual({ resultado: "cumprido", resumo: "Confirmou." });
  for (const v of ["", undefined, "x", "null", '{"resultado":"outro"}', '{"tipo":"saida"}']) expect(lerResultadoIa(v)).toBeNull();
});
test("todo modelo traz um propósito completo", () => {
  for (const m of MODELOS_LIGACAO) for (const c of ["nome", "objetivo", "sucesso", "saudacao"]) expect(m[c].length).toBeGreaterThan(5);
  for (const m of MODELOS_LIGACAO) expect(m.saudacao).toContain("assistente virtual");
});
