import { expect, test } from "bun:test";

import {
  NOTIFICACOES_EMAIL,
  resolverEmailDestino,
} from "./emails-notificacoes";

test("a seção E-mails traz só as duas notificações combinadas", () => {
  expect(NOTIFICACOES_EMAIL.map((n) => n.id)).toEqual(["reuniao", "metricas"]);
  expect(NOTIFICACOES_EMAIL.map((n) => n.titulo)).toEqual([
    "Notificação de reunião com cliente",
    "Métricas entregues por e-mail",
  ]);
});

test("as métricas vão para o e-mail de cadastro do dono da conta", () => {
  expect(
    resolverEmailDestino({ emailPerfil: "dono@empresa.com", emailLogin: "colab@empresa.com", ehDono: false }),
  ).toBe("dono@empresa.com");
});

test("sem perfil salvo, o dono recebe no e-mail do login", () => {
  expect(
    resolverEmailDestino({ emailPerfil: null, emailLogin: "dono@empresa.com", ehDono: true }),
  ).toBe("dono@empresa.com");
});

test("colaborador sem e-mail da conta não redireciona o destino para si", () => {
  expect(
    resolverEmailDestino({ emailPerfil: "", emailLogin: "colab@empresa.com", ehDono: false }),
  ).toBe("");
});
