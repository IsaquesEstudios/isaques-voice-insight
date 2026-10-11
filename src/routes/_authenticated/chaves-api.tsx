import { createFileRoute } from "@tanstack/react-router";

import { ApiKeysSection } from "@/components/api-keys-section";
import { DashboardShell } from "@/components/dashboard/shell";

export const Route = createFileRoute("/_authenticated/chaves-api")({
  head: () => ({
    meta: [
      { title: "API e chaves — Omniasyn" },
      { name: "description", content: "Cadastre as chaves de API usadas pelos seus atendentes de IA." },
      { property: "og:title", content: "API e chaves — Omniasyn" },
      { property: "og:description", content: "Chaves de API da sua conta Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">API e chaves</h1>
          <p className="mt-1 text-sm text-muted-foreground">Chaves usadas pela IA nos atendimentos, resumos de reunião e fluxos.</p>
        </div>
        <div className="w-full min-w-0"><ApiKeysSection /></div>
      </div>
    </DashboardShell>
  ),
});
