import { expect, test } from "bun:test";
import { limiteContasExtras, resumoItensExtras, selecionarContasPermitidas, valorMensalComExtra } from "./contas-extras";
import { PRECOS_EXTRAS } from "./planos";
const item = (lookup_key, unit_amount, quantity = 1) => ({ id: lookup_key, quantity, price: { id: lookup_key, lookup_key, unit_amount } });
test("+1 WhatsApp custa R$ 50/mês e aumenta R$ 250 para R$ 300", () => {
  const r = resumoItensExtras([item("whatsapp_oficial_mensal", 25000), item(PRECOS_EXTRAS.whatsapp, 5000)], "active");
  expect(r.mensalCentavos).toBe(30000); expect(limiteContasExtras(r.whatsapp)).toBe(2); expect(limiteContasExtras(r.instagram)).toBe(1);
});
test("+1 Instagram custa R$ 50/mês e aumenta R$ 250 para R$ 300", () => {
  const r = resumoItensExtras([item("whatsapp_oficial_mensal", 25000), item(PRECOS_EXTRAS.instagram, 5000)], "active");
  expect(r.mensalCentavos).toBe(30000); expect(limiteContasExtras(r.instagram)).toBe(2);
});
test("adicionais dos dois canais somam na mesma assinatura", () => {
  const r = resumoItensExtras([item("whatsapp_oficial_mensal", 25000), item(PRECOS_EXTRAS.instagram, 5000, 2), item(PRECOS_EXTRAS.whatsapp, 5000)], "active");
  expect(r.mensalCentavos).toBe(40000); expect(valorMensalComExtra(r.mensalCentavos)).toBe(45000);
});
test("assinatura inadimplente não libera contas extras", () => {
  expect(resumoItensExtras([item(PRECOS_EXTRAS.instagram, 5000, 2)], "past_due").instagram).toBe(0);
});
test("renovação mantém existentes mas novos números respeitam vagas pagas", () => {
  expect(selecionarContasPermitidas(["a"], ["a", "b", "c", "b"], 2)).toEqual(["a", "b"]);
  expect(selecionarContasPermitidas(["a"], ["a", "b"], 1)).toEqual(["a"]);
});