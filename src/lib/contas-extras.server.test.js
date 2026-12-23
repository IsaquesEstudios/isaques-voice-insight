import { beforeEach, afterEach, expect, mock, test, setSystemTime } from "bun:test";
import { PRECOS_EXTRAS } from "./planos";
let subscription, pending = false, pronta = true, hoje = 1667, principal = true;
const price = (lookup_key, unit_amount, id = lookup_key) => ({ id, lookup_key, unit_amount, currency: "brl", livemode: true, recurring: { interval: "month", interval_count: 1 } });
const preview = mock(async () => ({ amount_due: hoje }));
const update = mock(async (_id, params) => {
  if (!pending) {
    const i = params.items[0];
    const atual = subscription.items.data.find((x) => x.id === i.id);
    if (atual) atual.quantity = i.quantity;
    else subscription.items.data.push({ id: "addon", quantity: i.quantity, price: price(PRECOS_EXTRAS.whatsapp, 5000) });
  }
  return { ...subscription, pending_update: pending ? { expires_at: 1 } : null };
});
const stripe = { subscriptions: { retrieve: async () => structuredClone(subscription), update }, invoices: { createPreview: preview }, prices: { list: async ({ lookup_keys }) => ({ data: [price(lookup_keys[0], 5000)] }) } };
mock.module("./stripe.server", () => ({ createStripeClient: () => stripe }));
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: {
  rpc: async () => ({ data: pronta, error: null }),
  from: () => { const q = { select: () => q, eq: () => q, not: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: { stripe_subscription_id: "sub-test", environment: "live" }, error: null }) }; return q; },
} }));
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validator = (x) => x;
  const chain = { middleware: () => chain, inputValidator: (v) => { validator = v; return chain; }, handler: (fn) => (args = {}) => fn({ data: validator(args.data), context: { userId: "owner-test", isPrincipal: principal } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));
const { previaExtra, confirmarExtra, limitesContasDoDono } = await import("./contas-extras.server");
const { contratarContaExtra } = await import("./contas-extras.functions");
const oldSecret = process.env["STRIPE_SECRET_KEY"];
beforeEach(() => {
  process.env["STRIPE_SECRET_KEY"] = "test-only-not-a-real-key";
  subscription = { id: "sub-test", status: "active", livemode: true, metadata: { userId: "owner-test" }, cancel_at_period_end: false, pending_update: null, discounts: [], automatic_tax: { enabled: false }, items: { data: [{ id: "base", quantity: 1, price: price("whatsapp_oficial_mensal", 25000) }] } };
  pending = false; pronta = true; hoje = 1667; principal = true; update.mockClear(); preview.mockClear();
});
afterEach(() => { setSystemTime(); if (oldSecret === undefined) delete process.env["STRIPE_SECRET_KEY"]; else process.env["STRIPE_SECRET_KEY"] = oldSecret; });
test("prévia mostra R$250, adicional de R$50, novo total R$300 e proporcional real", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp");
  expect([p.atualCentavos, p.novoCentavos, p.hojeCentavos]).toEqual([25000, 30000, 1667]);
  expect(update).not.toHaveBeenCalled();
});
test("confirmar cobra uma única vez e libera a segunda conta", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp");
  await confirmarExtra("owner-test", p.token);
  await confirmarExtra("owner-test", p.token);
  expect(update).toHaveBeenCalledTimes(1);
  expect(update.mock.calls[0][1].payment_behavior).toBe("pending_if_incomplete");
  expect(update.mock.calls[0][1].proration_date).toBe(preview.mock.calls[0][0].subscription_details.proration_date);
  expect((await limitesContasDoDono("owner-test")).whatsapp).toBe(2);
});
test("mudança de proporcional exige nova confirmação sem cobrar", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp"); hoje = 1700;
  await expect(confirmarExtra("owner-test", p.token)).rejects.toThrow("cobrança mudou");
  expect(update).not.toHaveBeenCalled();
});
test("pagamento pendente não libera a conta extra", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp"); pending = true;
  await expect(confirmarExtra("owner-test", p.token)).rejects.toThrow("pagamento precisa");
  expect((await limitesContasDoDono("owner-test")).whatsapp).toBe(1);
});
test("cotação não pode ser usada por outro dono", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp");
  await expect(confirmarExtra("other-owner", p.token)).rejects.toThrow("expirou");
  expect(update).not.toHaveBeenCalled();
});
test("cotação expira após dez minutos", async () => {
  const now = Date.now(); const p = await previaExtra("owner-test", "live", "whatsapp"); setSystemTime(now + 11 * 60_000);
  await expect(confirmarExtra("owner-test", p.token)).rejects.toThrow("expirou");
  expect(update).not.toHaveBeenCalled();
});
test("token adulterado é recusado", async () => {
  const p = await previaExtra("owner-test", "live", "whatsapp");
  await expect(confirmarExtra("owner-test", `${p.token}x`)).rejects.toThrow("inválida");
  expect(update).not.toHaveBeenCalled();
});
test("Instagram sem preparação não pode ser cobrado", async () => {
  pronta = false;
  await expect(previaExtra("owner-test", "live", "instagram")).rejects.toThrow("precisa ser ativada");
  expect(update).not.toHaveBeenCalled();
});
test("colaborador não pode confirmar upgrade", async () => {
  principal = false;
  await expect(contratarContaExtra({ data: { token: "anything" } })).rejects.toThrow("Somente o titular");
  expect(update).not.toHaveBeenCalled();
});
test("teste grátis acrescenta R$50 mensais sem cobrar hoje", async () => {
  subscription.status = "trialing";
  const p = await previaExtra("owner-test", "live", "whatsapp");
  expect(p.hojeCentavos).toBe(0); expect(p.novoCentavos).toBe(30000); expect(preview).not.toHaveBeenCalled();
});
const comPlanoVoz = () => {
  process.env["VOZ_ATIVA"] = "1";
  stripe.prices.list = async ({ lookup_keys }) => ({ data: [price(lookup_keys[0], lookup_keys[0] === "omniasyn_voz_mensal" ? 49000 : 5000)] });
};
test("trocar para o plano de voz mantém o adicional, troca o item do plano e cobra uma vez", async () => {
  comPlanoVoz();
  try {
    const { previaPlanoVoz, confirmarPlanoVoz } = await import("./contas-extras.server");
    subscription.items.data.push({ id: "addon", quantity: 1, price: price(PRECOS_EXTRAS.whatsapp, 5000) });
    const p = await previaPlanoVoz("owner-test", "live");
    expect([p.atualCentavos, p.novoCentavos]).toEqual([30000, 54000]);
    expect(update).not.toHaveBeenCalled();
    await expect(confirmarExtra("owner-test", p.token)).rejects.toThrow("Confirmação inválida");
    await expect(confirmarPlanoVoz("other-owner", p.token)).rejects.toThrow("expirou");
    await confirmarPlanoVoz("owner-test", p.token);
    expect(update.mock.calls[0][1].items).toEqual([{ id: "base", price: "omniasyn_voz_mensal", quantity: 1 }]);
    subscription.items.data[0].price = price("omniasyn_voz_mensal", 49000);
    await confirmarPlanoVoz("owner-test", p.token);
    expect(update).toHaveBeenCalledTimes(1);
    const extra = await previaExtra("owner-test", "live", "whatsapp");
    expect(extra.novoCentavos).toBe(59000);
    await expect(confirmarPlanoVoz("owner-test", extra.token)).rejects.toThrow("Confirmação inválida");
  } finally { delete process.env["VOZ_ATIVA"]; }
});
test("plano de voz não é vendido enquanto estiver desligado", async () => {
  const { previaPlanoVoz } = await import("./contas-extras.server");
  await expect(previaPlanoVoz("owner-test", "live")).rejects.toThrow("não está disponível");
});
