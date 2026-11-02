import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, CreditCard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { temAcesso } from "@/components/assinatura-gate";
import { getMinhaAssinatura } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { PLANO_PADRAO, RECURSOS_PLANO, nomePlano, valorPlano } from "@/lib/planos";

const CHAVE = "omniasyn_plano_visto";

export function ListaRecursosPlano() {
  return (
    <ul className="space-y-2">
      {RECURSOS_PLANO.map((r) => (
        <li key={r} className="flex items-start gap-2 text-sm">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <span>{r}</span>
        </li>
      ))}
    </ul>
  );
}

/** Mostra a tabela do plano uma vez para quem ainda não assinou (logo após o cadastro). */
export function PlanoBoasVindas() {
  let env: ReturnType<typeof getStripeEnvironment> | null = null;
  try { env = getStripeEnvironment(); } catch { env = null; }
  const fn = useServerFn(getMinhaAssinatura);
  const q = useQuery({
    queryKey: ["minha-assinatura", env],
    queryFn: () => fn({ data: { environment: env! } }),
    enabled: !!env,
    staleTime: 60_000,
  });
  const [aberto, setAberto] = useState(false);
  const [checkout, setCheckout] = useState(false);

  useEffect(() => {
    if (!q.isSuccess || temAcesso(q.data ?? null)) return;
    if (localStorage.getItem(CHAVE) === "1") return;
    setAberto(true);
  }, [q.isSuccess, q.data]);

  const fechar = () => {
    try { localStorage.setItem(CHAVE, "1"); } catch { /* ignora */ }
    setAberto(false);
  };

  const preco = valorPlano(PLANO_PADRAO).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
      <DialogContent className={checkout ? "max-w-3xl" : "max-w-md"}>
        {checkout ? (
          <>
            <DialogHeader>
              <DialogTitle>Finalizar assinatura</DialogTitle>
              <DialogDescription>Complete o pagamento com segurança.</DialogDescription>
            </DialogHeader>
            <StripeEmbeddedCheckout
              priceId={PLANO_PADRAO}
              returnUrl={`${window.location.origin}/cobranca?checkout=ok`}
            />
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Bem-vindo à Omniasyn</DialogTitle>
              <DialogDescription>Veja tudo o que está incluído no seu plano.</DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border border-border p-4">
              <p className="font-semibold">{nomePlano(PLANO_PADRAO)}</p>
              <p className="mb-4 mt-1 text-2xl font-bold">
                {preco}
                <span className="text-sm font-normal text-muted-foreground"> /mês</span>
              </p>
              <ListaRecursosPlano />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={fechar}>Agora não</Button>
              <Button
                disabled={!env}
                onClick={() => {
                  try { localStorage.setItem(CHAVE, "1"); } catch { /* ignora */ }
                  setCheckout(true);
                }}
              >
                <CreditCard />Assinar
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
