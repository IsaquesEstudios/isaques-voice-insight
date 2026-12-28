import { expect, test } from "bun:test";
import { campanhaIaSchema, deBrasilia, ehNoite, paraBrasilia, proximaManha, dentroDaJanela, editarCampanhaIaSchema, proximoInicio, pendenciaCampanha, prepararContatos, propositoAntigo, textosDoContato } from "./campanha-ia";

const P = { objetivo: "Confirmar com [nome] o horário de [Dia e hora].", sucesso: "", contexto: "", saudacao: "Oi, [nome]!", voz_id: "google/gemini-live-1:Kore", velocidade: "normal", jeito: "formal", transferencia: "" };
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
test("confere início, tentativas e quantidade", () => {
  const ok = { nome: "Teste", id_configuracao_sip: "l", proposito: P, simultaneas: 2, inicio: "agora", tentativas: 3, contatos: [lead("Ana", "+5511999998888")] };
  expect(campanhaIaSchema.safeParse(ok).success).toBe(true);
  expect(campanhaIaSchema.safeParse({ ...ok, inicio: "2026-12-28T12:00:00.000Z" }).success).toBe(true);
  for (const m of [{ inicio: undefined }, { inicio: "amanhã" }, { simultaneas: 3 }, { tentativas: 4 }, { contatos: [] }, { nome: " " }, { proposito: { ...P, objetivo: "" } }])
    expect(campanhaIaSchema.safeParse({ ...ok, ...m }).success).toBe(false);
});
test("data e hora de Brasília vão e voltam; noite é das 21h às 8h", () => {
  expect(deBrasilia("2026-12-28", "09:30")?.toISOString()).toBe("2026-12-28T12:30:00.000Z");
  expect(deBrasilia("", "09:30")).toBeNull();
  expect(paraBrasilia(new Date("2026-12-28T01:05:00Z"))).toEqual({ data: "2026-12-27", hora: "22:05" });
  expect(["2026-12-28T10:59:00Z", "2026-12-28T11:00:00Z", "2026-12-28T23:59:00Z", "2026-12-29T00:00:00Z"].map((t) => ehNoite(new Date(t)))).toEqual([true, false, false, true]);
  expect(proximaManha(new Date("2026-12-28T01:00:00Z")).toISOString()).toBe("2026-12-28T11:00:00.000Z");
  expect(proximaManha(new Date("2026-12-28T05:00:00Z")).toISOString()).toBe("2026-12-28T11:00:00.000Z");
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
test("editar dispensa a lista e o início", () => {
  const ok = { id: "ab4818ab-f9d7-464b-b80c-a104cd7452c7", nome: "Teste", id_configuracao_sip: "l", proposito: P, simultaneas: 2, tentativas: 3 };
  expect(editarCampanhaIaSchema.safeParse(ok).success).toBe(true);
  for (const m of [{ id: "x" }, { inicio: "x" }]) expect(editarCampanhaIaSchema.safeParse({ ...ok, ...m }).success).toBe(false);
});
test("campanha pede missão, início e números de redirecionamento válidos; o resto é opcional", () => {
  const ok = { objetivo: "Convidar [nome].", saudacao: "Oi, [nome]!", despedida: "", quando_transferir: "", transferencias: [""] };
  const p = (m, colunas = []) => pendenciaCampanha({ ...ok, ...m }, colunas);
  expect(p({})).toBe("");
  expect(p({ objetivo: " " })).toContain("missão");
  expect(p({ saudacao: "" })).toContain("início");
  expect(p({ quando_transferir: "pedir" })).toContain("número");
  expect(p({ transferencias: ["11999998888"] })).toBe(""); // sem "quando", vale quando a pessoa pedir
  expect(p({ transferencias: ["11 99999-8888", "123"] })).toContain("123");
  expect(p({ quando_transferir: "pedir", transferencias: ["11 99999-8888", " "] })).toBe("");
  expect(p({ despedida: "Até [dia]!" })).toContain("[dia]");
  expect(p({ despedida: "Até [dia]!" }, ["dia"])).toBe("");
});
test("campanha antiga abre com tudo na missão", () => {
  expect(propositoAntigo({ ...P, objetivo: "Vender.", sucesso: "Aceitou.", contexto: "Rua A.", transferencia: "+5511999998888" }))
    .toMatchObject({ objetivo: "Vender.\nDeu certo se: Aceitou.\nRua A.", sucesso: "", contexto: "", transferencias: ["+5511999998888"], enquanto_atende: "proximo", despedida: "" });
  expect(propositoAntigo({ ...P, voz_id: "rime/coda:rio" }).voz_id).toBe("google/gemini-live-1:Aoede"); // voz que não existe mais
});
