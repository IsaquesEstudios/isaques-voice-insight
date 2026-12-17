import { describe, it, expect } from "vitest";
import { PAGINAS_EQUIPE, SECOES_EQUIPE, podeAcessar } from "./equipe";

it("Instagram preserva permissões antigas de Direct e Métricas", () => {
  expect(podeAcessar("/instagram-direct", { isOwner: false, permissoes: ["embreve.direct"] })).toBe(true);
  expect(podeAcessar("/instagram-metricas", { isOwner: false, permissoes: ["embreve.metricas"] })).toBe(true);
  expect(podeAcessar("/instagram-direct", { isOwner: false, permissoes: [] })).toBe(false);
});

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

it("quem tinha acesso a Publicar (Em breve) continua com acesso a Publicações do Instagram", () => {
  expect(podeAcessar("/instagram-publicar", { isOwner: false, permissoes: ["embreve.publicar"] })).toBe(true);
  expect(podeAcessar("/instagram-publicar", { isOwner: false, permissoes: ["instagram.direct"] })).toBe(false);
});

 describe("acesso às páginas de anúncios Meta", () => {
  for (const path of ["/meta-metricas", "/meta-origem", "/meta-publicos", "/meta-campanhas"]) {
    it(`${path} exige a permissão de anúncios para colaboradores`, () => {
      expect(podeAcessar(path, { isOwner: false, permissoes: [] })).toBe(false);
      expect(podeAcessar(path, { isOwner: false, permissoes: ["embreve.anuncios"] })).toBe(true);
      expect(podeAcessar(path, { isOwner: true, permissoes: [] })).toBe(true);
    });
  }
});
