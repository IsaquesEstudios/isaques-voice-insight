import { beforeEach, expect, mock, test } from "bun:test";
import { avaliarAcesso } from "./acesso";

let linhas, naStripe, criada, guardas;
mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validar = (d) => d;
  const c = { middleware: () => c, inputValidator: (v) => { validar = v; return c; }, handler: (h) => async (a) => h({ data: validar(a.data), context: { userId: "u1", claims: {} } }) };
  return c;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPaginaSemAssinatura: (p) => p }));
const q = { select: () => q, eq: () => q, then: (ok) => Promise.resolve({ data: linhas, error: null }).then(ok) };
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: () => q } }));
mock.module("@/lib/stripe.server", () => ({ getStripeErrorMessage: (e) => e.message, createStripeClient: () => ({
  customers: { search: async () => ({ data: [{ id: "c" }] }) }, prices: { list: async () => ({ data: [{ id: "pr", type: "recurring" }] }) },
  subscriptions: { list: async () => ({ data: naStripe }) }, checkout: { sessions: { create: async (d) => { criada = d; return { client_secret: "s" }; } } },
}) }));
const { createCheckoutSession } = await import("./payments.functions");
const assinar = (priceId = "whatsapp_oficial_mensal") => createCheckoutSession({ data: { priceId, returnUrl: "x", environment: "live" } });
beforeEach(() => { linhas = []; naStripe = []; criada = null; });

test("teste grátis só na primeira assinatura", async () => {
  await assinar(); expect(criada.subscription_data.trial_period_days).toBe(7);
  linhas = [{ status: "active", stripe_subscription_id: "cortesia:u1" }]; naStripe = [{ status: "incomplete_expired" }];
  await assinar(); expect(criada.subscription_data.trial_period_days).toBe(7);
  naStripe = [{ status: "canceled" }];
  await assinar(); expect(criada.subscription_data.trial_period_days).toBeUndefined();
  naStripe = []; linhas = [{ status: "canceled", stripe_subscription_id: "sub_1" }];
  await assinar(); expect(criada.subscription_data.trial_period_days).toBeUndefined();
});

test("não abre segunda assinatura nem vende o adicional sozinho", async () => {
  for (const status of ["active", "trialing", "past_due", "unpaid"]) {
    naStripe = [{ status }]; expect((await assinar()).error).toContain("já tem uma assinatura");
  }
  await expect(assinar("omniasyn_whatsapp_extra_mensal")).rejects.toThrow("Plano inválido");
  expect(criada).toBeNull();
});

test("adicional sozinho não libera; plano e assinaturas antigas continuam liberando", () => {
  const l = (price_id) => [{ status: "active", current_period_end: null, environment: "live", stripe_subscription_id: "sub", price_id }];
  expect(avaliarAcesso(l("omniasyn_instagram_extra_mensal"), "live")).toBeNull();
  for (const p of ["whatsapp_oficial_mensal", "price_antigo", null, undefined]) expect(avaliarAcesso(l(p), "live")).toBe("pago");
});
