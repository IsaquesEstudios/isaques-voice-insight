import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";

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
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <CalendarDays className="h-5 w-5 text-primary" />
            <div>
              <p className="text-sm font-semibold text-foreground">Google Agenda</p>
              <p className="text-xs text-muted-foreground">Sincronize a Agenda do painel e deixe a IA consultar horários livres.</p>
            </div>
          </div>
          <Button variant="outline" disabled title="Disponível assim que as credenciais do Google forem configuradas">
            Vincular Google (em breve)
          </Button>
        </div>
      </div>
    </DashboardShell>
  ),
});
