import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { DashboardShell } from "@/components/dashboard/shell";
import { LivekitAgentsSection } from "@/components/assistants/livekit-agents-section";
import { WhatsappAgentsSection } from "@/components/assistants/whatsapp-agents-section";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/assistentes")({
  validateSearch: (search) =>
    z.object({ aba: z.enum(["voz", "whatsapp"]).optional() }).parse(search),
  head: () => ({
    meta: [
      { title: "Assistentes Virtuais — Omniasyn" },
      {
        name: "description",
        content: "Crie e gerencie seus atendentes de IA de voz e de WhatsApp em um só lugar.",
      },
      { property: "og:title", content: "Assistentes Virtuais — Omniasyn" },
      {
        property: "og:description",
        content: "Atendentes de IA de voz e de WhatsApp na Omniasyn.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssistentesPage,
});

function AssistentesPage() {
  const { aba } = Route.useSearch();
  const navigate = useNavigate({ from: "/assistentes" });
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Assistentes Virtuais
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure todos os seus atendentes de IA: ligações e WhatsApp.
          </p>
        </div>

        <Tabs
          value="whatsapp"
          onValueChange={(v) => navigate({ search: { aba: v as "voz" | "whatsapp" } })}
        >
          {/* Aba de voz (Agentes Omniasyn) oculta temporariamente */}
          <TabsList>
            <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          </TabsList>
          {false && aba === "voz" && (
            <TabsContent value="voz" className="mt-6">
              <LivekitAgentsSection />
            </TabsContent>
          )}
          <TabsContent value="whatsapp" className="mt-6">
            <WhatsappAgentsSection />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardShell>
  );
}
