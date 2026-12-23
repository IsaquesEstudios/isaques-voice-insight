import { createFileRoute } from "@tanstack/react-router";
import { type StripeEnv, verifyWebhook } from "@/lib/stripe.server";
import { ehPlano } from "@/lib/planos";

async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}

function toIso(seconds?: number | null) {
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

function campos(subscription: any) {
  const item = subscription.items?.data?.find((i: { price?: { lookup_key?: string } }) => ehPlano(i.price?.lookup_key)) ?? subscription.items?.data?.[0];
  const priceId =
    item?.price?.lookup_key || item?.price?.metadata?.lovable_external_id || item?.price?.id;
  const periodStart = item?.current_period_start ?? subscription.current_period_start;
  const periodEnd = item?.current_period_end ?? subscription.current_period_end;
  return {
    price_id: priceId,
    product_id: typeof item?.price?.product === "string" ? item.price.product : item?.price?.product?.id ?? "",
    status: subscription.status,
    current_period_start: toIso(periodStart),
    current_period_end: toIso(periodEnd),
    cancel_at_period_end: !!subscription.cancel_at_period_end,
    canceled_at: toIso(subscription.ended_at ?? subscription.canceled_at),
    updated_at: new Date().toISOString(),
  };
}

async function upsertAssinatura(subscription: any, env: StripeEnv) {
  const userId = subscription.metadata?.userId;
  const chatDb = await db();
  if (!userId) {
    // Sem userId: só atualiza se já existir.
    const { error } = await chatDb
      .from("assinaturas")
      .update(campos(subscription))
      .eq("stripe_subscription_id", subscription.id)
      .eq("environment", env);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await chatDb.from("assinaturas").upsert(
    {
      user_id: userId,
      stripe_subscription_id: subscription.id,
      stripe_customer_id: typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id,
      environment: env,
      ...campos(subscription),
    },
    { onConflict: "stripe_subscription_id" },
  );
  if (error) throw new Error(error.message);
}

async function cancelarAssinatura(subscription: any, env: StripeEnv) {
  const chatDb = await db();
  const { error } = await chatDb
    .from("assinaturas")
    .update({
      status: "canceled",
      canceled_at: toIso(subscription.ended_at) ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_subscription_id", subscription.id)
    .eq("environment", env);
  if (error) throw new Error(error.message);
}

export const Route = createFileRoute("/api/public/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawEnv = new URL(request.url).searchParams.get("env");
        if (rawEnv !== "sandbox" && rawEnv !== "live") {
          return Response.json({ received: true, ignored: "invalid env" });
        }
        const env: StripeEnv = rawEnv;
        let event: { type: string; livemode?: boolean; data: { object: any; previous_attributes?: any } };
        try {
          event = await verifyWebhook(request, env);
        } catch (e) {
          console.error("Webhook inválido:", e);
          return new Response("Invalid signature", { status: 400 });
        }
        try {
          switch (event.type) {
            case "customer.subscription.created":
            case "customer.subscription.updated":
              await upsertAssinatura(event.data.object, env);
              break;
            case "customer.subscription.deleted":
              await cancelarAssinatura(event.data.object, env);
              break;
            // Recarga de ligações por Pix: a confirmação pode vir na hora ou depois.
            case "checkout.session.completed":
            case "checkout.session.async_payment_succeeded":
            case "charge.refunded": {
              // Pagamento de teste nunca vira saldo de verdade.
              const { ambienteCobranca } = await import("@/lib/acesso.server");
              if (env !== ambienteCobranca() || !!event.livemode !== (env === "live")) break;
              const { creditarRecarga, estornarRecarga } = await import("@/lib/voz.server");
              if (event.type === "charge.refunded") await estornarRecarga(event.data.object, event.data.previous_attributes);
              else await creditarRecarga(event.data.object);
              break;
            }
            default:
              console.log("Evento ignorado:", event.type);
          }
          return Response.json({ received: true });
        } catch (e) {
          console.error("Erro ao processar webhook:", e);
          return new Response("Webhook error", { status: 500 });
        }
      },
    },
  },
});
