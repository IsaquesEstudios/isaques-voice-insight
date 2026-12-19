import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell, HardDrive, Key, Megaphone, PhoneCall, PhoneIncoming, Video } from "lucide-react";
import { Switch } from "@/design-system/the-cozy-codex-533835";
import { definirSomMensagens, somMensagensAtivo } from "@/lib/preferencias-notificacao";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ArmazenamentoSection } from "@/components/configuracoes/armazenamento-section";
import { McpSection } from "@/components/configuracoes/mcp-section";
import { LinhasSipCard } from "@/components/ligacao/linhas-sip-card";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — Omniasyn" },
      { name: "description", content: "Notificações, voz, vídeo, armazenamento e conexão MCP da sua conta Omniasyn." },
      { property: "og:title", content: "Configurações — Omniasyn" },
      { property: "og:description", content: "Notificações, voz, vídeo, armazenamento e conexão MCP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConfiguracoesPage,
});

type SectionId = "notificacoes" | "voz" | "video" | "armazenamento" | "mcp";

const sections: { id: SectionId; label: string; icon: typeof Bell }[] = [
  { id: "notificacoes", label: "Notificações", icon: Bell },
  { id: "voz", label: "Voz", icon: PhoneCall },
  { id: "video", label: "Vídeo", icon: Video },
  { id: "armazenamento", label: "Armazenamento", icon: HardDrive },
  { id: "mcp", label: "Conexão MCP", icon: Key },
];

function ConfiguracoesPage() {
  const [active, setActive] = useState<SectionId>("notificacoes");
  const hash = useLocation({ select: (l) => l.hash });
  useEffect(() => {
    const alvo = sections.find((s) => s.id === hash);
    if (alvo) setActive(alvo.id);
  }, [hash]);

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Configurações
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ajuste notificações, voz, vídeo, armazenamento e conexões.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
          <Card className="border-border bg-card/20 p-2 backdrop-blur-2xl h-fit">
            <nav className="flex flex-col gap-0.5">
              {sections.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setActive(s.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors text-left",
                    active === s.id
                      ? "bg-primary/10 text-primary font-semibold"
                      : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
                  )}
                >
                  <s.icon className="h-4 w-4" />
                  {s.label}
                </button>
              ))}
            </nav>
          </Card>

          <div className="space-y-6">
            {active === "notificacoes" && <NotificacoesSection />}
            {active === "armazenamento" && <ArmazenamentoSection />}
            {active === "voz" && <VozSection />}
            {active === "video" && <VideoSection />}
            {active === "mcp" && <McpSection />}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

function VozSection() {
  const atalhos = [
    { to: "/ligacao", icon: PhoneCall, titulo: "Fazer ligação", desc: "Digite o número e ligue pelo computador, com sua voz ou com um assistente virtual." },
    { to: "/atendente-ia", icon: PhoneIncoming, titulo: "Receber ligações", desc: "Configure a recepcionista com IA que atende as chamadas dos seus números." },
    { to: "/campanhas", icon: Megaphone, titulo: "Campanhas por lista", desc: "Envie um CSV de leads e use os campos da lista no prompt de cada ligação." },
  ] as const;
  return (
    <>
      <LinhasSipCard />
      <Card className="border-border bg-card/20 backdrop-blur-2xl">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Ligações</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {atalhos.map((a) => (
            <Link key={a.to} to={a.to} className="rounded-lg border border-border p-3 transition-colors hover:bg-foreground/[0.04]">
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                <a.icon className="h-4 w-4 text-primary" />
                {a.titulo}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{a.desc}</span>
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}

function VideoSection() {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Reunião em vídeo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-border p-3">
          <span>
            <span className="block text-sm font-medium text-foreground">Salas de reunião</span>
            <span className="block text-xs text-muted-foreground">Crie, agende e entre nas reuniões em vídeo do painel.</span>
          </span>
          <Button asChild size="sm"><Link to="/reunioes">Abrir reuniões</Link></Button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-border p-3">
          <span>
            <span className="block text-sm font-medium text-foreground">Link padrão de reunião</span>
            <span className="block text-xs text-muted-foreground">
              O link enviado ao cliente nas confirmações e lembretes é definido em cada assistente virtual, na parte de reuniões.
            </span>
          </span>
          <Button asChild size="sm" variant="outline"><Link to="/assistentes">Abrir assistentes</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function NotificacoesSection() {
  const [som, setSom] = useState(true);
  useEffect(() => setSom(somMensagensAtivo()), []);
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Notificações</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-semibold text-foreground">WhatsApp</p>
        <label htmlFor="som-mensagens" className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
          <span>
            <span className="block text-sm font-medium text-foreground">Som ao receber mensagens</span>
            <span className="block text-xs text-muted-foreground">Toca um aviso sonoro quando chega uma nova mensagem. Vale para este navegador.</span>
          </span>
          <Switch
            id="som-mensagens"
            checked={som}
            onChange={(e) => {
              setSom(e.target.checked);
              definirSomMensagens(e.target.checked);
              toast.success(e.target.checked ? "Som ativado." : "Som desativado.");
            }}
          />
        </label>
      </CardContent>
    </Card>
  );
}
