import { describe, expect, it } from "vitest";
import { atendimentoCompleto, emailValido, montarMensagem, normalizarNumero } from "./notificacoes-atendimento";

describe("notificações de atendimento", () => {
  it("só considera completo quando todos os campos têm valor", () => {
    expect(atendimentoCompleto(["Nome", "Email"], { Nome: "Ana", Email: "" })).toBe(false);
    expect(atendimentoCompleto(["Nome", "Email"], { Nome: "Ana", Email: "a@b.com" })).toBe(true);
    expect(atendimentoCompleto([], { Nome: "Ana" })).toBe(false);
  });
  it("normaliza número com DDI 55 e rejeita inválido", () => {
    expect(normalizarNumero("(11) 99999-8888")).toBe("5511999998888");
    expect(normalizarNumero("+55 11 99999-8888")).toBe("5511999998888");
    expect(normalizarNumero("123")).toBeNull();
  });
  it("valida e-mail", () => {
    expect(emailValido("dono@empresa.com")).toBe(true);
    expect(emailValido("dono@")).toBe(false);
  });
  it("transbordo leva telefone e resumo", () => {
    const m = montarMensagem({ tipo: "transbordo", agente: "Ana", clienteNome: "Luan", clienteTelefone: "5511920141737", resumo: "Quer falar com gerente." });
    expect(m.texto).toContain("+5511920141737");
    expect(m.texto).toContain("Quer falar com gerente.");
  });
});

import { dividirDetalhes, limparVariavel } from "./notificacoes-atendimento";
describe("modelo de notificação", () => {
  test("detalhes longos viram partes de até 950 caracteres", () => {
    const partes = dividirDetalhes("palavra ".repeat(300).trim());
    expect(partes.length).toBe(3);
    expect(partes.every((p) => p.length <= 950)).toBe(true);
    expect(partes[0].startsWith("(Parte 1/3)")).toBe(true);
  });
  test("detalhes curtos seguem em uma mensagem", () => {
    expect(dividirDetalhes("ok")).toEqual(["ok"]);
  });
  test("remove quebras de linha das variáveis", () => {
    expect(limparVariavel("a\nb")).toBe("a | b");
  });
});
