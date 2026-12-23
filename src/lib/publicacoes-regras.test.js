import { describe, expect, it } from "bun:test";
import { arquivosDe, classificarErroMeta, erroDoContainer, esperaTentativa, planoRepeticao, statusParaTela } from "./publicacoes-regras";

describe("erros da Meta", () => {
  it("separa limite, falha passageira e recusa definitiva", () => {
    expect(classificarErroMeta({ code: 9, error_subcode: 2207042 }, 400).tipo).toBe("limite");
    expect(classificarErroMeta({ code: -1, error_subcode: 2207001 }, 400).tipo).toBe("temporario");
    expect(classificarErroMeta(undefined, 503).tipo).toBe("temporario");
    expect(classificarErroMeta({ code: 36003, error_subcode: 2207009 }, 400).tipo).toBe("definitivo");
  });
  it("bloqueio por spam não é repetido, mesmo com código de excesso de chamadas", () => {
    expect(classificarErroMeta({ code: 4, error_subcode: 2207051 }, 400).tipo).toBe("definitivo");
  });
  it("autorização vencida pede nova conexão", () => {
    const e = classificarErroMeta({ code: 190, message: "token" }, 401);
    expect([e.tipo, e.message.includes("Conecte a conta novamente")]).toEqual(["definitivo", true]);
  });
  it("lê o subcódigo no status do contêiner", () => {
    expect(erroDoContainer("Error: 2207053").tipo).toBe("temporario");
    expect(erroDoContainer("Error: 2207026").tipo).toBe("definitivo");
  });
});

describe("repetição e tela", () => {
  const conteudo = { midias: [{ tipo: "IMAGE", caminho: "u/agendadas/a.jpg" }], arquivos_liberados_em: null };
  it("aproveita o que a rede recebeu, reenvia ou pede o arquivo", () => {
    expect(planoRepeticao({ container_id: "c", recebido_em: "x", opcoes: {} }, { ...conteudo, arquivos_liberados_em: "x" })).toBe("aproveitar");
    expect(planoRepeticao({ container_id: null, recebido_em: null, opcoes: {} }, conteudo)).toBe("reenviar");
    expect(planoRepeticao({ container_id: null, recebido_em: null, opcoes: {} }, { ...conteudo, arquivos_liberados_em: "x" })).toBe("sem_arquivo");
  });
  it("reúne arquivos e capas sem repetir e ignora links", () => {
    expect(arquivosDe([{ tipo: "IMAGE", caminho: "a" }, { tipo: "IMAGE", url: "https://x" }], [{ capa: { caminho: "b" } }, { capa: { caminho: "b" } }])).toEqual(["a", "b"]);
  });
  it("envio antecipado continua aparecendo como agendado", () => {
    const depois = new Date(Date.now() + 6e5).toISOString(), antes = new Date(Date.now() - 6e4).toISOString();
    expect(statusParaTela("pronto", depois)).toBe("agendado");
    expect(statusParaTela("pronto", antes)).toBe("processando");
    expect(statusParaTela("vencido", antes)).toBe("erro");
  });
  it("espera cresce e tem teto", () => expect([1, 2, 3, 9].map(esperaTentativa)).toEqual([60000, 180000, 540000, 540000]));
});
