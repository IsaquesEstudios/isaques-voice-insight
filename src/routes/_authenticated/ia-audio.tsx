import { createFileRoute } from "@tanstack/react-router";

import { LivekitAgentsSection } from "@/components/assistants/livekit-agents-section";
import { DashboardShell } from "@/components/dashboard/shell";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";

export const Route = createFileRoute("/_authenticated/ia-audio")({
  head: () => ({ meta: [{ title: "IA de áudio — Omniasyn" }, { name: "description", content: "Crie as vozes da sua IA e teste a conversa pelo navegador." }] }),
  component: IaAudioPage,
});

function IaAudioPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <LigacoesNav />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">IA de áudio</h1>
          <p className="mt-1 text-sm text-muted-foreground">Crie a IA que fala, escolha a voz e teste pelo navegador. A voz criada aqui aparece na Recepcionista IA.</p>
        </div>
        <LivekitAgentsSection />
      </div>
    </DashboardShell>
  );
}
