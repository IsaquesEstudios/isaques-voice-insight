import { createFileRoute } from "@tanstack/react-router";
import { GoogleAgendaCard } from "@/components/google-agenda-card";

import { ApiKeysSection } from "@/components/api-keys-section";
import { DashboardShell } from "@/components/dashboard/shell";

export const Route = createFileRoute("/_authenticated/chaves-api")({
  head: () => ({
    meta: [
      { title: "Integrações — Omniasyn" },
      { name: "description", content: "Chaves de API e integrações como o Google Agenda." },
      { property: "og:title", content: "Integrações — Omniasyn" },
      { property: "og:description", content: "Integrações da sua conta Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Integrações</h1>
          <p className="mt-1 text-sm text-muted-foreground">Chaves de API e serviços conectados à sua conta.</p>
        </div>
        <div className="w-full min-w-0"><ApiKeysSection /></div>
        <GoogleAgendaCard />
      </div>
    </DashboardShell>
  ),
});
