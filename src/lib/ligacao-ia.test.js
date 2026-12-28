import { expect, test } from "bun:test";
import { REAL } from "./voz-tarifas";
import { adicionalVoz, lerResultadoIa, ligacaoIaSchema, normalizarVoz, numerosDeRedirecionamento, preencherNome, VOZ_DO_AGENTE } from "./ligacao-ia";

const BASE = { telefone_destino: "+5511999998888", id_configuracao_sip: "l1", objetivo: "Confirmar a consulta.", saudacao: "Oi, sou a assistente virtual.", voz_id: "google/gemini-live-1:Kore" };
test("a IA acrescenta o mesmo valor em toda voz", () => {
  expect(["google/gemini-live-1:Kore", "rime/coda:rio", ""].map((v) => adicionalVoz(v) / REAL)).toEqual([0.2, 0.2, 0.2]);
});
test("voz do agente: vazia, antiga ou estranha vira a padrão, campo por campo", () => {
  for (const v of [null, undefined, "x", {}, { voz_id: "rime/coda:rio", velocidade: "turbo", jeito: 3 }]) expect(normalizarVoz(v)).toEqual(VOZ_DO_AGENTE);
  expect(normalizarVoz({ voz_id: "google/gemini-live-1:Puck", velocidade: "rapida", jeito: "direto" })).toEqual({ voz_id: "google/gemini-live-1:Puck", velocidade: "rapida", jeito: "direto" });
});
test("redirecionamento: a lista vale, o campo antigo ainda serve e números repetidos saem", () => {
  expect(numerosDeRedirecionamento({ transferencias: ["+5511999990001", "+5511999990002", "+5511999990001"], transferencia: "+5511999990003" })).toEqual(["+5511999990001", "+5511999990002"]);
  expect(numerosDeRedirecionamento({ transferencia: "+5511999990003" })).toEqual(["+5511999990003"]);
  expect(numerosDeRedirecionamento({ transferencia: "" })).toEqual([]);
  for (const transferencias of [["123"], ["+14155550100"], Array.from({ length: 6 }, (_, i) => `+551199999000${i}`)]) expect(ligacaoIaSchema.safeParse({ ...BASE, transferencias }).success).toBe(false);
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

test("prompt grande entra inteiro até o limite, e nunca passa do que a sala aguenta", async () => {
  const { cortarConhecimento } = await import("./ligacao-ia");
  const bytes = (t) => Buffer.byteLength(JSON.stringify(t));
  expect(cortarConhecimento("a".repeat(33_489)).length).toBe(33_489);
  expect(cortarConhecimento("a".repeat(60_000)).length).toBe(45_000);
  for (const t of ["ção\n".repeat(15_000), "😀".repeat(30_000)]) { const c = cortarConhecimento(t); expect(bytes(c)).toBeLessThanOrEqual(48_000); expect([t.startsWith(c), c.isWellFormed(), bytes(c) > 47_000]).toEqual([true, true, true]); }
});
