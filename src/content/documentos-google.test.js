import { expect, test } from "bun:test";
import privacidade from "./privacidade";
import termos from "./termos";

test("a privacidade explica YouTube, Google Meu Negócio, IA e como sair", () => {
  for (const t of ["Serviços de API do YouTube", "Google Meu Negócio", "Google Gemini", "em até 30 dias", "https://www.youtube.com/t/terms", "https://policies.google.com/privacy", "https://myaccount.google.com/permissions"]) expect(privacidade).toContain(t);
});
test("os termos levam aos Termos do YouTube", () => expect(termos).toContain("https://www.youtube.com/t/terms"));
