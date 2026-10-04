import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Lock, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getMinhaAssinatura, type MinhaAssinatura } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";

function ambiente() {
  try {
    return getStripeEnvironment();
  } catch {
    return null;
  }
}

export function temAcesso(a: MinhaAssinatura) {
  if (!a) return false;
  const fim = a.currentPeriodEnd ? new Date(a.currentPeriodEnd).getTime() : null;
  const noPrazo = fim === null || fim > Date.now();
  if (["active", "trialing", "past_due"].includes(a.status)) return noPrazo;
  if (a.status === "canceled") return fim !== null && fim > Date.now();
  return false;
}

/** Libera o conteúdo só para quem tem a assinatura ativa (ou cancelada dentro do mês pago). */
export function AssinaturaGate({ children }: { children: ReactNode }) {
  const env = ambiente();
  const fn = useServerFn(getMinhaAssinatura);
  const q = useQuery({
    queryKey: ["minha-assinatura", env],
    queryFn: () => fn({ data: { environment: env! } }),
    enabled: !!env,
    staleTime: 60_000,
    gcTime: 30 * 60_000,
  });

  // Pagamentos ainda não configurados nesta versão: não bloqueia ninguém.
  if (!env) return <>{children}</>;

  if (q.data === undefined && q.isLoading) {
    return (
      <div className="flex justify-center py-20 text-muted-foreground">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (!temAcesso(q.data ?? null)) {
    return (
      <Card className="mx-auto mt-10 max-w-lg border-border bg-card/20 backdrop-blur-2xl">
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <Lock className="size-8 text-primary" />
          <div>
            <p className="text-lg font-semibold">WhatsApp disponível no plano WhatsApp Oficial API</p>
            <p className="mt-1 text-sm text-muted-foreground">Assine para liberar conversas, números, assistentes, modelos e disparos.</p>
          </div>
          <Button asChild>
            <Link to="/configuracoes">Assinar agora</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      {q.data?.status === "past_due" ? (
        <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          Não conseguimos cobrar sua assinatura. Atualize o cartão em{" "}
          <Link to="/configuracoes" className="font-medium underline">Configurações → Faturamento</Link>{" "}
          para não perder o acesso.
        </div>
      ) : null}
      {children}
    </>
  );
}
