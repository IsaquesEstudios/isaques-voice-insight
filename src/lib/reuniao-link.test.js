import { describe, expect, test } from "bun:test";
import { normalizarReuniao } from "./agenda-ia";
import { avisoSalaReuniao, confirmarComLink, linkNaDescricao, normalizarLinkReuniao } from "./reuniao-link";

describe("link padrão e aviso de reunião", () => {
  test("preserva o link padrão ao salvar e reabrir a configuração", () => {
    const cfg = normalizarReuniao({ ativo: true, linkPadrao: " https://meet.google.com/abc-defg-hij " });
    expect(normalizarReuniao(JSON.parse(JSON.stringify(cfg))).linkPadrao).toBe("https://meet.google.com/abc-defg-hij");
  });
  test("não aceita protocolos executáveis ou credenciais no link", () => {
    expect(normalizarLinkReuniao("javascript:alert(1)")).toBe("");
    expect(normalizarLinkReuniao("https://usuario:senha@meet.google.com/sala")).toBe("");
  });
  test("a confirmação inclui o link definido, sem duplicá-lo", () => {
    const link = "https://meet.google.com/abc-defg-hij";
    const resposta = confirmarComLink("Confirmado.", link);
    expect(resposta).toBe(`Confirmado.\n\nLink da reunião: ${link}`);
    expect(confirmarComLink(resposta, link)).toBe(resposta);
    expect(linkNaDescricao(resposta)).toBe(link);
  });
  test("não avisa sem reuniões marcadas", () => {
    expect(avisoSalaReuniao(false, [])).toBeNull();
  });
  test("não avisa quando Google está conectado", () => {
    expect(avisoSalaReuniao(true, [{ id: "r1", descricao: null }])).toBeNull();
  });
  test("avisa no caso de reuniões sem Google e distingue as sem link", () => {
    expect(avisoSalaReuniao(false, [{ id: "r1", descricao: "Link da reunião: https://meet.google.com/abc-defg-hij" }, { id: "r2", descricao: null }])).toEqual({ id: "reuniao-sala-r1-1", semLink: 1, total: 2 });
  });
});