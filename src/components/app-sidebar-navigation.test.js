import { describe, expect, it } from "vitest";
import {
  alternarGrupo,
  estadoVisualMenu,
  grupoDaRota,
  itemEstaAtivo,
} from "./app-sidebar-navigation";

const grupos = [
  {
    label: "Plataforma",
    items: [{ url: "/agenda" }, { url: "/assistentes" }],
  },
  {
    label: "Redes sociais",
    items: [
      {
        url: "/instagram-direct",
        activePaths: ["/instagram-direct", "/instagram-metricas"],
      },
    ],
  },
];

describe("navegação retrátil do menu", () => {
  it("reconhece a página atual e suas subpáginas", () => {
    expect(itemEstaAtivo({ url: "/agenda" }, "/agenda")).toBe(true);
    expect(itemEstaAtivo({ url: "/agenda" }, "/agenda/nova")).toBe(true);
    expect(itemEstaAtivo({ url: "/agenda" }, "/leads")).toBe(false);
  });

  it("abre o grupo da rota ativa, inclusive pelos caminhos relacionados", () => {
    expect(grupoDaRota(grupos, "/instagram-metricas")).toBe("Redes sociais");
    expect(grupoDaRota(grupos, "/dashboard")).toBeNull();
  });

  it("mantém somente um grupo aberto e permite fechar o grupo atual", () => {
    expect(alternarGrupo("Plataforma", "Redes sociais")).toBe("Redes sociais");
    expect(alternarGrupo("Plataforma", "Plataforma")).toBeNull();
  });

  it("expande por cima da página ao passar o mouse sem fixar o menu", () => {
    expect(estadoVisualMenu(false, true, false)).toEqual({ sobreposto: true, compacto: false });
  });

  it("volta aos ícones quando o mouse sai sem fixação", () => {
    expect(estadoVisualMenu(false, false, false)).toEqual({ sobreposto: false, compacto: true });
  });

  it("mantém o menu fixo aberto mesmo depois que o mouse sai", () => {
    expect(estadoVisualMenu(true, false, false)).toEqual({ sobreposto: false, compacto: false });
  });

  it("não usa expansão por mouse no celular", () => {
    expect(estadoVisualMenu(false, true, true)).toEqual({ sobreposto: false, compacto: false });
  });
});
