import { describe, expect, it } from "vitest";
import { dentroDaJanela, escolherContato, explicarErro } from "./apoio";

const contatos = [
  { nome: "Carlos Silva", fone: "5511999990001" },
  { nome: "Carlos Eduardo", fone: "5521988880002" },
  { nome: "João da Silva", fone: "5531977770003" },
];
const achar = (termo) => escolherContato(contatos, termo, (c) => [c.nome, c.fone], (c) => `${c.nome} (${c.fone})`, "no WhatsApp");

describe("conexão com assistentes", () => {
  it("acha o contato pelo nome sem acento ou pelo telefone", () => {
    expect(achar("joao da silva").fone).toBe("5531977770003");
    expect(achar("+55 (21) 98888-0002").nome).toBe("Carlos Eduardo");
  });
  it("lista as opções quando o nome é ambíguo e avisa quando não existe", () => {
    expect(() => achar("Carlos")).toThrow(/Há 2 contatos.*Carlos Silva.*Carlos Eduardo/);
    expect(() => achar("Marina")).toThrow(/Nenhum contato "Marina"/);
  });
  it("só permite responder até 24 horas depois da última mensagem do contato", () => {
    expect(dentroDaJanela(new Date(Date.now() - 23 * 3600e3).toISOString())).toBe(true);
    expect(dentroDaJanela(new Date(Date.now() - 25 * 3600e3).toISOString())).toBe(false);
    expect(dentroDaJanela(null)).toBe(false);
  });
  it("explica as falhas em português", () => {
    expect(explicarErro(new Error("Re-engagement message (código 131047)"))).toMatch(/Janela de 24h expirada/);
    expect(explicarErro(new Error("Unauthorized: Invalid token"))).toMatch(/conecte a Omniasyn novamente/);
    expect(explicarErro(new Error("Assinatura necessária: assine o Plano Omniasyn em Cobrança para usar esta função."))).toMatch(/Assinatura necessária/);
    expect(explicarErro(new Error("(#10) This message is sent outside of allowed window. [2018278]"))).toMatch(/janela de 24 horas/);
  });
});
