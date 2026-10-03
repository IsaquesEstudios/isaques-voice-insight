import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { useServerFn } from "@tanstack/react-start";
import { useCallback } from "react";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { createCheckoutSession } from "@/lib/payments.functions";

export function StripeEmbeddedCheckout({ priceId, returnUrl }: { priceId: string; returnUrl: string }) {
  const criar = useServerFn(createCheckoutSession);
  const fetchClientSecret = useCallback(async (): Promise<string> => {
    const result = await criar({ data: { priceId, returnUrl, environment: getStripeEnvironment() } });
    if ("error" in result) throw new Error(result.error);
    if (!result.clientSecret) throw new Error("O pagamento não retornou uma sessão válida.");
    return result.clientSecret;
  }, [criar, priceId, returnUrl]);

  return (
    <div id="checkout" className="w-full">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}
