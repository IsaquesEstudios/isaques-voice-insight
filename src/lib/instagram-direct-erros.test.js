import { expect, test } from "bun:test";
import { classificarErroMeta, avisoFalhaDirect, INTERVALO_DIRECT_MS } from "./instagram-direct-erros";

test("distingue autorização expirada, permissão, janela e limite da Meta", () => {
  expect(classificarErroMeta(190)).toBe("failed_auth");
  expect(classificarErroMeta(10)).toBe("failed_permission");
  expect(classificarErroMeta(10, 2018278)).toBe("failed_window");
  expect(classificarErroMeta(4)).toBe("failed_rate");
  expect(classificarErroMeta(undefined, undefined, 429)).toBe("failed_rate");
  expect(classificarErroMeta(999)).toBe("failed_meta");
});
test("apenas códigos fechados de falha produzem aviso, sucesso e conteúdo arbitrário não", () => {
  expect(avisoFalhaDirect("sent")).toBeNull();
  expect(avisoFalhaDirect("processing")).toBeNull();
  expect(avisoFalhaDirect("segredo-do-provedor")).toBeNull();
  expect(avisoFalhaDirect("failed_ai")).not.toBeNull();
});
test("Direct consulta mensagens a cada cinco segundos", () => {
  expect(INTERVALO_DIRECT_MS).toBe(5000);
});