import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CreditCard, ExternalLink, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { StripeEmbeddedCheckout } from "@/components/StripeEmbeddedCheckout";
import { temAcesso } from "@/components/assinatura-gate";
import { createPortalSession, getMinhaAssinatura } from "@/lib/payments.functions";
import { getStripeEnvironment } from "@/lib/stripe";
import { ListaRecursosPlano } from "@/components/plano-boas-vindas";
import { PLANO_PADRAO, ehPlano, nomePlano, valorPlano } from "@/lib/planos";
import { ContaExtraButton } from "@/components/conta-extra-button";
import { moedaExtra } from "@/lib/contas-extras";
import { VozSection } from "@/components/voz/voz-section";

function ambiente() {
  try {
    return getStripeEnvironment();
  } catch {
    return null;
  }
}

export function FaturamentoSection() {
  const env = ambiente();
  const assinaturaFn = useServerFn(getMinhaAssinatura);
  const portalFn = useServerFn(createPortalSession);
  const [checkout, setCheckout] = useState(false);
  const qc = useQueryClient();
  const [voltouDoPagamento] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("checkout") === "ok",
  );

  const assinatura = useQuery({
    queryKey: ["minha-assinatura", env],
    queryFn: () => { if (!env) throw new Error("Pagamentos indisponíveis."); return assinaturaFn({ data: { environment: env } }); },
    enabled: !!env,
    staleTime: 0,
    // Após o pagamento, o Stripe avisa o servidor em alguns segundos: consulta até liberar.
    refetchInterval: (q) => (voltouDoPagamento && !temAcesso(q.state.data ?? null) ? 2000 : false),
  });

  const ativa = temAcesso(assinatura.data ?? null);
  // Pagamento atrasado também precisa do botão que leva à fatura.
  const existente = ativa || ["past_due", "unpaid", "paused"].includes(assinatura.data?.status ?? "");
  const cortesia = ativa && !!assinatura.data?.cortesia;
  const jaAtiva = useRef(ativa);
  useEffect(() => {
    if (ativa && !jaAtiva.current) {
      // Assinatura acabou de ser liberada: atualiza todas as páginas.
      qc.invalidateQueries();
      if (voltouDoPagamento) toast.success("Assinatura ativa! Todas as seções foram liberadas.");
    }
    jaAtiva.current = ativa;
  }, [ativa, qc, voltouDoPagamento]);

  const abrirPortal = async () => {
    if (!env) return;
    const r = await portalFn({ data: { returnUrl: window.location.href, environment: env } });
    if ("error" in r) return toast.error(r.error);
    window.open(r.url, "_blank");
  };

  return (
    <div className="space-y-6">
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Assinatura</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <PaymentTestModeBanner />
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-background/40 p-4">
          <div>
            <p className="text-sm font-medium">{nomePlano(ehPlano(assinatura.data?.priceId) ? assinatura.data?.priceId : PLANO_PADRAO)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {cortesia ? "Acesso de cortesia · sem cobrança" : assinatura.data?.avisoExtras ? "Valor mensal indisponível no momento" : `${assinatura.data?.mensalCentavos != null ? moedaExtra(assinatura.data.mensalCentavos) : valorPlano(PLANO_PADRAO).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} por mês`}
              {ativa && assinatura.data?.currentPeriodEnd
                ? ` · ${assinatura.data.cancelAtPeriodEnd ? "termina" : "renova"} em ${new Date(assinatura.data.currentPeriodEnd).toLocaleDateString("pt-BR")}`
                : ""}
            </p>
          </div>
          {cortesia ? null : existente ? (
            <Button variant="outline" onClick={abrirPortal}>
              <ExternalLink />Gerenciar assinatura
            </Button>
          ) : (
            <Button disabled={!env || checkout} onClick={() => setCheckout(true)}>
              <CreditCard />Assinar
            </Button>
          )}
        </div>
        <ListaRecursosPlano />
        {ativa && !cortesia ? <section className="contas-extras-cobranca" aria-label="Contas adicionais">
          <h3>Contas adicionais</h3>
          {assinatura.data?.avisoExtras ? <p role="status">{assinatura.data.avisoExtras}</p> : null}
          <div className="contas-extras-canal"><div><p>WhatsApp</p><p>{assinatura.data?.extrasWhatsapp != null ? `${assinatura.data.extrasWhatsapp} adicional(is) contratado(s) · ` : ""}+R$ 50/mês por conta extra</p></div><ContaExtraButton canal="whatsapp" /></div>
          <div className="contas-extras-canal"><div><p>Direct Instagram</p><p>{assinatura.data?.extrasInstagram != null ? `${assinatura.data.extrasInstagram} adicional(is) contratado(s) · ` : ""}+R$ 50/mês por conta extra</p></div><ContaExtraButton canal="instagram" /></div>
          <p>Desconectar contas não cancela os adicionais. Consulte sua fatura e gerencie alterações em Gerenciar assinatura.</p>
        </section> : null}
        {checkout && !ativa ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => setCheckout(false)}
          >
            <div
              className="relative max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sticky top-0 z-20 flex justify-end bg-white/95 px-4 py-3">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white shadow hover:bg-neutral-700"
                  onClick={() => setCheckout(false)}
                >
                  <X className="h-4 w-4" />Fechar
                </button>
              </div>
              <StripeEmbeddedCheckout
                priceId={PLANO_PADRAO}
                returnUrl={`${window.location.origin}/cobranca?checkout=ok`}
              />
            </div>
          </div>,
          document.body,
        ) : null}
      </CardContent>
    </Card>
    {assinatura.isSuccess ? <VozSection temAssinatura={existente && !cortesia} /> : null}
    </div>
  );
}
