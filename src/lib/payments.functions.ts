import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { exigirPaginaSemAssinatura } from "@/lib/permissao-middleware";
import { ehCortesia } from "@/lib/acesso";
import { PLANO_PADRAO } from "@/lib/planos";
import { type StripeEnv, createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";

type CheckoutSessionResult = { clientSecret: string } | { error: string };

async function resolveOrCreateCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  options: { email?: string; userId?: string },
): Promise<string> {
  if (options.userId && !/^[a-zA-Z0-9_-]+$/.test(options.userId)) {
    throw new Error("Invalid userId");
  }
  if (options.userId) {
    const found = await stripe.customers.search({
      query: `metadata['userId']:'${options.userId}'`,
      limit: 1,
    });
    if (found.data.length) return found.data[0].id;
  }
  if (options.email) {
    const existing = await stripe.customers.list({ email: options.email, limit: 1 });
    if (existing.data.length) {
      const customer = existing.data[0];
      if (options.userId && customer.metadata?.userId !== options.userId) {
        await stripe.customers.update(customer.id, {
          metadata: { ...customer.metadata, userId: options.userId },
        });
      }
      return customer.id;
    }
  }
  const created = await stripe.customers.create({
    ...(options.email && { email: options.email }),
    ...(options.userId && { metadata: { userId: options.userId } }),
  });
  return created.id;
}

export const createCheckoutSession = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((data: { priceId: string; returnUrl: string; environment: StripeEnv }) => {
    // Os adicionais só entram dentro de uma assinatura existente, nunca como compra separada.
    if (data.priceId !== PLANO_PADRAO) throw new Error("Plano inválido");
    if (data.environment !== "sandbox" && data.environment !== "live") throw new Error("Ambiente inválido");
    return data;
  })
  .handler(async ({ data, context }): Promise<CheckoutSessionResult> => {
    try {
      const { userId, claims } = context;
      const email = (claims as { email?: string } | null)?.email ?? undefined;
      const stripe = createStripeClient(data.environment);

      const prices = await stripe.prices.list({ lookup_keys: [data.priceId] });
      if (!prices.data.length) throw new Error("Plano não encontrado");
      const stripePrice = prices.data[0];
      const isRecurring = stripePrice.type === "recurring";

      const customerId = await resolveOrCreateCustomer(stripe, { email, userId });

      const { data: registradas, error: erroRegistradas } = await (await import("@/integrations/supabase/chat-db.server")).chatDb
        .from("assinaturas").select("status, environment, stripe_subscription_id").eq("user_id", userId).eq("environment", data.environment);
      if (erroRegistradas) throw new Error("Não foi possível conferir sua assinatura. Tente novamente.");
      const naStripe = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
      const historico = [...((registradas ?? []) as { status: string; stripe_subscription_id: string }[]).filter((l) => !ehCortesia(l)), ...naStripe.data]
        .map((l) => l.status).filter((s) => !s.startsWith("incomplete"));
      if (naStripe.data.some((s) => ["active", "trialing", "past_due", "unpaid", "paused"].includes(s.status))) {
        throw new Error("Sua conta já tem uma assinatura. Use Gerenciar assinatura em Cobrança para reativar ou atualizar o pagamento.");
      }
      // O teste grátis vale uma única vez por conta.
      const testeGratis = historico.length === 0;

      const session = await stripe.checkout.sessions.create({
        line_items: [{ price: stripePrice.id, quantity: 1 }],
        mode: isRecurring ? "subscription" : "payment",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer: customerId,
        allow_promotion_codes: true,
        metadata: { userId, managed_payments: "false" },
        ...(isRecurring && { subscription_data: { metadata: { userId }, ...(testeGratis ? { trial_period_days: 7 } : {}) } }),
      });

      return { clientSecret: session.client_secret ?? "" };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });

export type MinhaAssinatura = {
  status: string;
  priceId: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Acesso gratuito concedido pela plataforma, sem cobrança na Stripe. */
  cortesia?: boolean;
  extrasWhatsapp?: number;
  extrasInstagram?: number;
  mensalCentavos?: number;
  avisoExtras?: string;
} | null;

export const getMinhaAssinatura = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<MinhaAssinatura> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    // Mesma regra do servidor: registra a cortesia de conta antiga e a reconhece aqui.
    const { consultarAcesso } = await import("./acesso.server");
    const { PLANO_CORTESIA, PREFIXO_CORTESIA } = await import("./acesso");
    const acesso = await consultarAcesso(context.userId, data.environment).catch(() => null);
    if (acesso?.tipo === "cortesia") return { status: "active", priceId: PLANO_CORTESIA, currentPeriodEnd: null, cancelAtPeriodEnd: false, cortesia: true };
    const { data: row, error } = await chatDb
      .from("assinaturas")
      .select("status, price_id, current_period_end, cancel_at_period_end")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .not("stripe_subscription_id", "like", `${PREFIXO_CORTESIA}%`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return null;
    if (!row) return null;
    const { assinaturaStripeDoDono } = await import("./contas-extras.server");
    const { resumoItensExtras } = await import("./contas-extras");
    const conta = await assinaturaStripeDoDono(context.userId, data.environment).catch(() => null);
    const resumo = conta ? resumoItensExtras(conta.subscription.items.data, conta.subscription.status) : null;
    return {
      status: conta?.subscription.status ?? row.status,
      priceId: row.price_id,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: !!row.cancel_at_period_end,
      ...(resumo ? { extrasWhatsapp: resumo.whatsapp, extrasInstagram: resumo.instagram, mensalCentavos: resumo.mensalCentavos } : {}),
      ...(!conta ? { avisoExtras: "Não foi possível consultar os adicionais na Stripe. Tente novamente mais tarde." } : {}),
    };
  });

export const createPortalSession = createServerFn({ method: "POST" })
  .middleware([exigirPaginaSemAssinatura("/cobranca")])
  .inputValidator((data: { returnUrl: string; environment: StripeEnv }) => data)
  .handler(async ({ data, context }): Promise<{ url: string } | { error: string }> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: row } = await chatDb
      .from("assinaturas")
      .select("stripe_customer_id")
      .eq("user_id", context.userId)
      .eq("environment", data.environment)
      .not("stripe_subscription_id", "like", "cortesia:%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!row?.stripe_customer_id) return { error: "Nenhuma assinatura encontrada." };
    try {
      const stripe = createStripeClient(data.environment);
      const portal = await stripe.billingPortal.sessions.create({
        customer: row.stripe_customer_id,
        return_url: data.returnUrl,
      });
      return { url: portal.url };
    } catch (error) {
      return { error: getStripeErrorMessage(error) };
    }
  });
