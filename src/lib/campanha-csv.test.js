import { expect, test } from "bun:test";
import { camposDesconhecidos, detectarCampos, lerLeads, partesPrompt, preencherPrompt } from "./campanha-csv";

test("os campos vêm das colunas do próprio arquivo", () => {
  expect(detectarCampos(["Nome", " Telefone ", "Valor da Parcela", "", "nome"])).toEqual(["nome", "telefone", "valor_da_parcela"]);
});

test("cada lead leva todos os campos do CSV e o telefone normalizado", () => {
  const r = lerLeads(["Nome", "Celular", "Plano"], [
    { Nome: "Ana", Celular: "(11) 99999-1234", Plano: "Ouro" },
    { Nome: "Bia", Celular: "11999991234", Plano: "Prata" },
    { Nome: "Sem número", Celular: "", Plano: "Ouro" },
  ]);
  expect(r.colunaTelefone).toBe("celular");
  expect(r.leads).toEqual([{ nome: "Ana", telefone: "+5511999991234", campos: { nome: "Ana", celular: "+5511999991234", plano: "Ouro" } }]);
  expect(r.ignorados).toBe(2);
});

test("sem coluna de telefone nenhum lead é aceito", () => {
  const r = lerLeads(["nome", "plano"], [{ nome: "Ana", plano: "Ouro" }]);
  expect(r.colunaTelefone).toBeNull();
  expect(r.leads).toEqual([]);
});

test("o prompt recebe os valores do lead no lugar de [campo]", () => {
  expect(preencherPrompt("Olá [Nome], seu plano é [plano]. [outro]", { nome: "Ana", plano: "Ouro" })).toBe("Olá Ana, seu plano é Ouro. [outro]");
});

test("marcadores que não existem na lista são apontados", () => {
  const campos = ["nome", "plano"];
  expect(camposDesconhecidos("Oi [nome], [cidade] e [Plano] [cidade]", campos)).toEqual(["cidade"]);
  expect(partesPrompt("Oi [nome]!", campos)).toEqual([
    { texto: "Oi ", campo: null, existe: false },
    { texto: "[nome]", campo: "nome", existe: true },
    { texto: "!", campo: null, existe: false },
  ]);
});
