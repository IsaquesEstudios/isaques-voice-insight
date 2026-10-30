import { createFileRoute } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard/shell";
import { FaturamentoSection } from "@/components/faturamento-section";

export const Route = createFileRoute("/_authenticated/cobranca")({
  head: () => ({
    meta: [
      { title: "Cobrança — Omniasyn" },
      { name: "description", content: "Gerencie sua assinatura, plano e pagamentos na Omniasyn." },
      { property: "og:title", content: "Cobrança — Omniasyn" },
      { property: "og:description", content: "Assinatura, plano e pagamentos da sua conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CobrancaPage,
});

function CobrancaPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Cobrança</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie sua assinatura, plano e pagamentos.
          </p>
        </div>
        <FaturamentoSection />
      </div>
    </DashboardShell>
  );
}
