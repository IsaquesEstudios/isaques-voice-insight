import { expect, test } from "bun:test";
import { campanhaIaSchema, dentroDaJanela, editarCampanhaIaSchema, proximoInicio, prepararContatos, textosDoContato } from "./campanha-ia";

const P = { objetivo: "Confirmar com [nome] o horário de [Dia e hora].", sucesso: "", contexto: "", saudacao: "Oi, [nome]!", voz_id: "xai/tts-1:ara", velocidade: "normal", jeito: "formal", transferencia: "" };
const lead = (nome, telefone, campos = {}) => ({ nome, telefone, campos });
test("janela usa o horário de Brasília, com fim exclusivo", () => {
  const j = { dias: [1, 2, 3, 4, 5], hora_inicio: 9, hora_fim: 18 };
  const em = (t) => dentroDaJanela(j, new Date(t)); // 28/12/2026 é segunda-feira
  expect([em("2026-12-28T11:59:00Z"), em("2026-12-28T12:00:00Z"), em("2026-12-28T20:59:00Z"), em("2026-12-28T21:00:00Z"), em("2026-12-27T15:00:00Z")]).toEqual([false, true, true, false, false]);
  expect(dentroDaJanela({ dias: [0], hora_inicio: 20, hora_fim: 21 }, new Date("2026-12-27T23:30:00Z"))).toBe(true);
});
test("[coluna] muda por contato; nome igual ao telefone não é falado", () => {
  const c = lead("Ana", "+5511999998888", { cliente: "Ana", dia_e_hora: "terça, às 14h" });
  expect(textosDoContato(P, c)).toMatchObject({ nome: "Ana", objetivo: "Confirmar com Ana o horário de terça, às 14h.", saudacao: "Oi, Ana!" });
  expect(textosDoContato(P, { ...c, nome: c.telefone }).saudacao).toBe("Oi!");
});
test("fica fora quem é do exterior ou está sem uma coluna usada no texto", () => {
  const r = prepararContatos(P, [lead("Ana", "+5511999998888", { dia_e_hora: "terça" }), lead("Bia", "+5511999997777", { dia_e_hora: " " }), lead("Cid", "+14155550100", { dia_e_hora: "x" })]);
  expect([r.prontos.map((c) => c.nome), r.semCampo, r.fora]).toEqual([["Ana"], 1, 1]);
});
test("confere horário, dias, tentativas e quantidade", () => {
  const ok = { nome: "Teste", id_configuracao_sip: "l", proposito: P, simultaneas: 2, dias: [1], hora_inicio: 9, hora_fim: 18, tentativas: 3, contatos: [lead("Ana", "+5511999998888")] };
  expect(campanhaIaSchema.safeParse(ok).success).toBe(true);
  for (const m of [{ dias: [] }, { dias: [7] }, { hora_fim: 9 }, { hora_inicio: 6 }, { hora_fim: 23 }, { simultaneas: 3 }, { tentativas: 4 }, { contatos: [] }, { nome: " " }, { proposito: { ...P, objetivo: "" } }])
    expect(campanhaIaSchema.safeParse({ ...ok, ...m }).success).toBe(false);
});
test("diz quando a campanha começa a ligar", () => {
  const semana = { dias: [1, 2, 3, 4, 5], hora_inicio: 9, hora_fim: 18 };
  const em = (t, j = semana) => proximoInicio(j, new Date(t));
  expect(em("2026-12-28T15:00:00Z")).toBe(""); // segunda, meio-dia: já está ligando
  expect(em("2026-12-28T00:13:00Z")).toBe("amanhã, segunda, às 9h"); // domingo, 21h13
  expect(em("2026-12-28T11:00:00Z")).toBe("hoje, às 9h");
  expect(em("2027-01-01T22:00:00Z")).toBe("segunda, às 9h"); // sexta à noite
  expect(em("2026-12-28T00:13:00Z", { ...semana, dias: [0] })).toBe("domingo que vem, às 9h");
});
test("editar confere horário e dispensa a lista", () => {
  const ok = { id: "ab4818ab-f9d7-464b-b80c-a104cd7452c7", nome: "Teste", id_configuracao_sip: "l", proposito: P, simultaneas: 2, dias: [1], hora_inicio: 9, hora_fim: 18, tentativas: 3 };
  expect(editarCampanhaIaSchema.safeParse(ok).success).toBe(true);
  for (const m of [{ id: "x" }, { hora_fim: 9 }, { dias: [] }]) expect(editarCampanhaIaSchema.safeParse({ ...ok, ...m }).success).toBe(false);
});
