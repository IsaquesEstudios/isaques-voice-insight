import { describe, expect, it } from "vitest";
import { passosVisiveis } from "./primeiros-passos";

describe("guia Comece por aqui", () => {
  it("mostra ao dono da conta os seis passos, com equipe e faturamento", () => {
    const ids = passosVisiveis({ isOwner: true, permissoes: [] }).map((p) => p.id);
    expect(ids).toEqual(["canais", "assistente", "agenda", "equipe", "faturamento", "teste"]);
  });

  it("esconde do colaborador os passos de páginas que ele não pode abrir", () => {
    const passos = passosVisiveis({ isOwner: false, permissoes: ["whatsapp.conversas"] });
    expect(passos.map((p) => p.id)).toEqual(["teste"]);
  });

  it("mantém só os atalhos liberados dentro de um passo", () => {
    const passos = passosVisiveis({ isOwner: false, permissoes: ["whatsapp.numeros"] });
    expect(passos).toHaveLength(1);
    expect(passos[0]?.acoes.map((a) => a.to)).toEqual(["/whatsapp-numeros"]);
  });

  it("não mostra passo algum antes de conferir o acesso", () => {
    expect(passosVisiveis(undefined)).toEqual([]);
  });
});
