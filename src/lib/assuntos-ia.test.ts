import { describe, expect, it } from "vitest";
import { escolherAssunto, type AssuntoIa } from "./assuntos-ia";

const fin: AssuntoIa = { nome: "Financiamento", gatilhos: "financiar, parcela, entrada, juros", instrucoes: "Regras de crédito" };
const loc: AssuntoIa = { nome: "Locação", gatilhos: "alugar, aluguel, fiador", instrucoes: "Regras de aluguel" };

describe("escolherAssunto", () => {
  it("ativa o assunto citado pelo cliente", () => {
    expect(escolherAssunto([fin, loc], ["Olá", "queria saber como funciona para financiar"])?.nome).toBe("Financiamento");
  });
  it("troca para o assunto novo mais recente", () => {
    expect(escolherAssunto([fin, loc], ["quero financiar", "e para alugar, vocês têm?"])?.nome).toBe("Locação");
  });
  it("mantém o assunto anterior quando a mensagem atual não cita nenhum", () => {
    expect(escolherAssunto([fin, loc], ["qual o valor da entrada?", "minha renda é 5 mil"])?.nome).toBe("Financiamento");
  });
  it("sem citação, não envia nenhum assunto", () => {
    expect(escolherAssunto([fin, loc], ["oi, bom dia"])).toBeNull();
  });
});
