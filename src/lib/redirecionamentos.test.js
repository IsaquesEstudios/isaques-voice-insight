import { expect, test } from "bun:test";
import { contarPorCanal, resumoPorCanal } from "./redirecionamentos";

test("conta separadamente as conversas aguardando atendente de cada canal", () => {
  const total = contarPorCanal([{ canal: "whatsapp" }, { canal: "instagram" }, { canal: "whatsapp" }]);
  expect(total).toEqual({ whatsapp: 2, instagram: 1 });
  expect(resumoPorCanal(total)).toBe("2 no WhatsApp e 1 no Instagram");
  expect(resumoPorCanal(contarPorCanal([{ canal: "instagram" }]))).toBe("1 no Instagram");
});
