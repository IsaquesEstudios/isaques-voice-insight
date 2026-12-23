import { createFileRoute } from "@tanstack/react-router";

import { DashboardShell } from "@/components/dashboard/shell";
import { LinhasSipCard } from "@/components/ligacao/linhas-sip-card";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { NumerosSection } from "@/components/voz/numeros-section";

export const Route = createFileRoute("/_authenticated/ligacao-numeros")({
  head: () => ({ meta: [{ title: "Números de telefone — Omniasyn" }, { name: "description", content: "Compre um número ou use a linha da sua operadora para ligar e receber." }] }),
  component: NumerosPage,
});

function NumerosPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <LigacoesNav />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Números de telefone</h1>
          <p className="mt-1 text-sm text-muted-foreground">Compre um número aqui ou use a linha que você já tem.</p>
        </div>
        <NumerosSection />
        <LinhasSipCard />
      </div>
    </DashboardShell>
  );
}
