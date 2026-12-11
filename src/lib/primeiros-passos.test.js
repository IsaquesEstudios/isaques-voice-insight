import { describe, expect, it } from "vitest";
import { atalhosVisiveis, canaisProntos, canalSemAtendente, passosVisiveis } from "./primeiros-passos";

describe("guia Comece por aqui", () => {
  it("mostra ao dono da conta os três passos, na ordem", () => {
    const ids = passosVisiveis({ isOwner: true, permissoes: [] }).map((p) => p.id);
    expect(ids).toEqual(["ia", "assistente", "canais"]);
  });

  it("mantém equipe e faturamento como atalhos para o dono", () => {
    expect(atalhosVisiveis({ isOwner: true, permissoes: [] }).map((a) => a.to)).toEqual(["/equipe", "/cobranca"]);
  });

  it("mostra ao colaborador só o passo e a rede que ele pode configurar", () => {
    const passos = passosVisiveis({ isOwner: false, permissoes: ["whatsapp.numeros"] });
    expect(passos.map((p) => p.id)).toEqual(["canais"]);
    expect(passos[0]?.rotas).toEqual(["/whatsapp-numeros"]);
  });

  it("não mostra passo algum antes de conferir o acesso", () => {
    expect(passosVisiveis(undefined)).toEqual([]);
  });

  it("não exige rede alguma, mas rede conectada precisa de atendente", () => {
    expect(canalSemAtendente([])).toBe(false);
    expect(canalSemAtendente([{ conectado: false, comAtendente: false }])).toBe(false);
    expect(canalSemAtendente([{ conectado: true, comAtendente: true }, { conectado: true, comAtendente: false }])).toBe(true);
  });

  it("deixa o passo das redes pronto só com uma rede conectada e todas com atendente", () => {
    expect(canaisProntos([{ conectado: false, comAtendente: false }])).toBe(false);
    expect(canaisProntos([{ conectado: true, comAtendente: false }])).toBe(false);
    expect(canaisProntos([{ conectado: true, comAtendente: true }, { conectado: false, comAtendente: false }])).toBe(true);
  });
});
