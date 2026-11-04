import { describe, it, expect } from "vitest";
import { PAGINAS_EQUIPE, SECOES_EQUIPE, podeAcessar } from "./equipe";

// A reunião em vídeo voltou ao menu, agora dentro da seção "Em breve".
describe("reunião em vídeo no menu", () => {
  it("fica na seção Em breve e não mais em Gestão", () => {
    const secao = SECOES_EQUIPE.find((s) =>
      s.paginas.some((p) => p.paths.includes("/reunioes")),
    );
    expect(secao?.id).toBe("embreve");
    expect(secao?.nome).toBe("Em breve");
    expect(PAGINAS_EQUIPE.some((p) => p.id === "outros.reunioes")).toBe(false);
  });

  it("quem já tinha a permissão antiga continua com acesso", () => {
    expect(
      podeAcessar("/reunioes", { isOwner: false, permissoes: ["outros.reunioes"] }),
    ).toBe(true);
  });

  it("colaborador sem a permissão não abre a página", () => {
    expect(
      podeAcessar("/reunioes", { isOwner: false, permissoes: ["outros.leads"] }),
    ).toBe(false);
  });
});
