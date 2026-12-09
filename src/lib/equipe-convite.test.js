import { expect, it } from "vitest";
import { contatoEquipeSchema, convitePodeEnviar, linkConviteEquipe } from "./equipe-convite";
it("exige e-mail no cadastro do colaborador", () => {
  expect(contatoEquipeSchema.safeParse({ email: "", telefone: "+55 11 99999-9999" }).success).toBe(false);
});
it("exige número com país e DDD", () => {
  expect(contatoEquipeSchema.safeParse({ email: "maria@example.com", telefone: "" }).success).toBe(false);
  expect(contatoEquipeSchema.safeParse({ email: "maria@example.com", telefone: "9999" }).success).toBe(false);
  expect(contatoEquipeSchema.parse({ email: "Maria@example.com", telefone: "+55 11 99999-9999" })).toEqual({ email: "maria@example.com", telefone: "5511999999999" });
});
it("link leva à definição da senha e mantém o token fora da consulta enviada ao servidor", () => {
  const link = new URL(linkConviteEquipe("https://app.omniasyn.com", "token-de-teste", "invite"));
  expect(link.pathname).toBe("/reset-password");
  expect(link.search).toBe("");
  expect(new URLSearchParams(link.hash.slice(1)).get("type")).toBe("invite");
});
it("WhatsApp só envia após a aprovação do template", () => {
  expect(convitePodeEnviar("APPROVED")).toBe(true);
  for (const status of ["PENDING", "REJECTED", "ERRO", "NAO_CRIADO"]) expect(convitePodeEnviar(status)).toBe(false);
});
