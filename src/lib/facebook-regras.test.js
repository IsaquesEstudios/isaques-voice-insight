import { expect, test } from "bun:test";
import { janelaMessenger, pausaDirectAtiva, correspondeDirect, paginaFacebook } from "./facebook-regras";
import { podeAcessar } from "./equipe";
const agora = Date.parse("2026-12-10T22:00:00Z");
test("Facebook respeita a janela de 24 horas para responder", () => {
  expect(janelaMessenger(new Date(agora - 24*3600000 + 1).toISOString(), agora)).toBe(true);
  expect(janelaMessenger(new Date(agora - 24*3600000).toISOString(), agora)).toBe(false);
  expect(janelaMessenger(null, agora)).toBe(false);
});
test("Facebook usa a mesma pausa de 24 horas do Instagram", () => {
  expect(pausaDirectAtiva(true, new Date(agora - 24*3600000 + 1).toISOString(), agora)).toBe(true);
  expect(pausaDirectAtiva(true, new Date(agora - 24*3600000).toISOString(), agora)).toBe(false);
});
test("Responder não inclui atendimentos finalizados", () => {
  expect(correspondeDirect("pendente", false, false, "", "Contato", true)).toBe(false);
  expect(correspondeDirect("pendente", false, false, "", "Contato", false)).toBe(true);
});
test("Facebook não aceita referência a outra Página", () => {
  expect(paginaFacebook.safeParse({ pageId: "123", fbId: "456" }).success).toBe(false);
  expect(paginaFacebook.safeParse({ pageId: "123", fbId: "123" }).success).toBe(true);
});
for (const [path, grant] of [["/facebook-messenger", "facebook.messenger"], ["/facebook-metricas", "facebook.metricas"], ["/facebook-configuracoes", "facebook.configuracoes"]]) {
  test(`colaborador precisa de permissão própria para ${path}`, () => {
    expect(podeAcessar(path, { isOwner: false, permissoes: [] })).toBe(false);
    expect(podeAcessar(path, { isOwner: false, permissoes: ["instagram.direct"] })).toBe(false);
    expect(podeAcessar(path, { isOwner: false, permissoes: [grant] })).toBe(true);
  });
}
test("fila separa Facebook dos demais canais", async () => {
  const { contarPorCanal, resumoPorCanal } = await import("./redirecionamentos");
  const total = contarPorCanal([{ canal: "facebook" }, { canal: "facebook" }, { canal: "instagram" }]);
  expect(total.facebook).toBe(2);
  expect(total.instagram).toBe(1);
  expect(total.whatsapp).toBe(0);
  expect(resumoPorCanal(total)).toBe("1 no Instagram e 2 no Facebook");
});
