import { expect, test } from "bun:test";
import { AVISO_ELEGIBILIDADE, explicarErroGrupo } from "./whatsapp-grupos";

test("recusa por elegibilidade explica a exigência de conta oficial", () => {
  const msg = explicarErroGrupo({ code: 100, message: "Unsupported post request. Object does not support this operation" });
  expect(msg).toContain("não liberou grupos para este número");
  expect(msg).toContain(AVISO_ELEGIBILIDADE);
  expect(msg).toContain("código 100");
});

test("autorização vencida pede para reconectar", () => {
  expect(explicarErroGrupo({ code: 190, message: "Error validating access token" })).toContain("Conecte o WhatsApp novamente");
});

test("outros erros mostram o motivo informado pela Meta", () => {
  expect(explicarErroGrupo({ code: 131000, message: "Something went wrong" })).toContain("Something went wrong (código 131000)");
});
