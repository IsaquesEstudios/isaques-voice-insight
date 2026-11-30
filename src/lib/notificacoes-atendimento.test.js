import { describe, expect, it } from "vitest";
import { dividirDetalhes, limparVariavel, atendimentoCompleto, emailValido, montarMensagem, normalizarNumero } from "./notificacoes-atendimento";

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

describe("modelo de notificação", () => {
  it("detalhes longos viram partes de até 950 caracteres", () => {
    const partes = dividirDetalhes("palavra ".repeat(300).trim());
    expect(partes.length).toBe(3);
    expect(partes.every((p) => p.length <= 950)).toBe(true);
    expect(partes[0].startsWith("(Parte 1/3)")).toBe(true);
  });
  it("detalhes curtos seguem em uma mensagem", () => {
    expect(dividirDetalhes("ok")).toEqual(["ok"]);
  });
  it("remove quebras de linha das variáveis", () => {
    expect(limparVariavel("a\nb")).toBe("a | b");
  });
});

import { dadosFinaisDoAtendente, detalhesNotificacao as detalhes, nomeDosDados } from "./notificacoes-atendimento";

describe("dados finais exatos na notificação", () => {
  const resumoFinal = "RESUMO DO ATENDIMENTO\n\n- Nome: Rayan Penteado\n- Cidade: Bauru\n- Simulação: crédito R$ 200.000,00, parcela aproximada R$ 1.660,00\n- Parcela cabe no orçamento: Sim\n\nUm consultor entrará em contato.";
  it("envia todas as linhas do bloco final, com valores exatos", () => {
    const linhas = dadosFinaisDoAtendente([{ direcao: "entrada", texto: "Sim" }, { direcao: "saida", texto: resumoFinal }]);
    expect(linhas).toEqual(["Nome: Rayan Penteado", "Cidade: Bauru", "Simulação: crédito R$ 200.000,00, parcela aproximada R$ 1.660,00", "Parcela cabe no orçamento: Sim"]);
    const d = detalhes({ tipo: "completo", agente: "Cesar", resumo: linhas.join(" | ") });
    expect(d).toContain("R$ 1.660,00");
  });
  it("funciona para qualquer segmento", () => {
    const linhas = dadosFinaisDoAtendente([{ direcao: "saida", texto: "Pedido:\n1. Produto: Pizza grande\n2. Endereço: Rua A, 10\n3. Pagamento: Pix" }]);
    expect(linhas).toEqual(["Produto: Pizza grande", "Endereço: Rua A, 10", "Pagamento: Pix"]);
  });
  it("sem bloco de dados retorna null", () => {
    expect(dadosFinaisDoAtendente([{ direcao: "saida", texto: "Obrigado pelo contato!" }])).toBeNull();
  });
  it("usa o nome informado e ignora Não informado", () => {
    expect(nomeDosDados(["Nome: Rayan"])).toBe("Rayan");
    expect(nomeDosDados(["Nome: Não informado"])).toBeNull();
  });
});
