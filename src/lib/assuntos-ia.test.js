import { describe, expect, it } from "vitest";
import { escolherAssunto } from "./assuntos-ia";

const fin = { nome: "Financiamento", gatilhos: "financiar, parcela, entrada, juros", instrucoes: "Regras de crédito" };
const loc = { nome: "Locação", gatilhos: "alugar, aluguel, fiador", instrucoes: "Regras de aluguel" };

const comportamento = "Você é um atendente virtual, seu nome é Jean. Não faça promessas e não busque respostas fora deste conteúdo.";
const cesar = [
  { nome: "imovel", gatilhos: "", instrucoes: `${comportamento} Compra de casas, apartamentos e terrenos.` },
  { nome: "emprestimo", gatilhos: "", instrucoes: `${comportamento} Crédito pessoal e análise de renda.` },
  { nome: "simulação", gatilhos: "", instrucoes: `${comportamento} Calcule o valor das parcelas e os juros.` },
];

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
  it("reconhece casa como imóvel sem gatilhos manuais", () => {
    expect(escolherAssunto(cesar, ["quero comprar uma casa"])?.nome).toBe("imovel");
  });
  it("reconhece apto como imóvel", () => {
    expect(escolherAssunto(cesar, ["estou procurando um apto"])?.nome).toBe("imovel");
  });
  it("reconhece grana como empréstimo", () => {
    expect(escolherAssunto(cesar, ["preciso de grana"])?.nome).toBe("emprestimo");
  });
  it("prioriza a intenção de simulação sobre o contexto anterior", () => {
    expect(escolherAssunto(cesar, ["quero uma casa", "quanto fica a parcela desse imóvel?"])?.nome).toBe("simulação");
  });
  it("extrai automaticamente termos exclusivos das instruções", () => {
    const assuntos = [
      { nome: "Setor A", gatilhos: "", instrucoes: `${comportamento} Atendimento sobre matrículas escolares.` },
      { nome: "Setor B", gatilhos: "", instrucoes: `${comportamento} Atendimento sobre entregas de encomendas.` },
    ];
    expect(escolherAssunto(assuntos, ["preciso consultar minha matrícula"])?.nome).toBe("Setor A");
  });
  it("não usa comportamento compartilhado para escolher um setor", () => {
    expect(escolherAssunto(cesar, ["Jean, você pode fazer promessas?"])).toBeNull();
  });
  it("não confunde palavras que apenas começam com o gatilho", () => {
    expect(escolherAssunto([fin, loc], ["a entradação não é um termo válido"])).toBeNull();
  });
  it("mantém o assunto após uma confirmação sem novo tema", () => {
    expect(escolherAssunto(cesar, ["preciso de crédito", "sim, obrigado"])?.nome).toBe("emprestimo");
  });
});
