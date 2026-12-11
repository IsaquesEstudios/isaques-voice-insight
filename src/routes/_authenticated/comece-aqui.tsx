import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2 } from "lucide-react";

import { CriarAssistenteDialog } from "@/components/assistants/whatsapp-agents-section";
import { DashboardShell } from "@/components/dashboard/shell";
import { CanaisDialog, ChavesDialog, useCanais } from "@/components/primeiros-passos/canais";
import { Badge, Card } from "@/design-system/the-cozy-codex-533835";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { atalhosVisiveis, passosVisiveis, type IdPasso } from "@/lib/primeiros-passos";
import { getGeminiCredentialStatus, listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";

export const Route = createFileRoute("/_authenticated/comece-aqui")({
  head: () => ({
    meta: [
      { title: "Comece por aqui — Omniasyn" },
      { name: "description", content: "Os primeiros passos para preparar sua conta Omniasyn e começar a atender." },
      { property: "og:title", content: "Comece por aqui — Omniasyn" },
      { property: "og:description", content: "Primeiros passos para preparar sua conta Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ComeceAquiPage,
});

function ComeceAquiPage() {
  const acesso = useMeuAcesso();
  const passos = passosVisiveis(acesso.data);
  const atalhos = atalhosVisiveis(acesso.data);
  const [aberto, setAberto] = useState<IdPasso | null>(null);
  const statusGemini = useServerFn(getGeminiCredentialStatus);
  const listarAgentes = useServerFn(listWhatsappAiAgents);
  const gemini = useQuery({ queryKey: ["gemini-credential-status"], queryFn: () => statusGemini() });
  const agentes = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listarAgentes() });
  const canais = useCanais();
  const feito: Record<IdPasso, boolean> = {
    ia: Boolean(gemini.data?.configured),
    assistente: (agentes.data ?? []).length > 0,
    canais: canais.prontos,
  };
  const tudoPronto = passos.length === 3 && passos.every((p) => feito[p.id]);

  return (
    <DashboardShell>
      <div className="flex w-full flex-col gap-(--space-8)">
        <header className="flex flex-col gap-(--space-2)">
          <Badge variant="success" className="self-start">Primeiros passos</Badge>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Comece por aqui</h1>
          <p className="text-sm text-muted-foreground">
            Três passos para a IA começar a atender. Clique em um cartão para configurar; ele fica verde quando estiver pronto.
          </p>
          <p role="status" className="text-sm font-medium text-success">
            {tudoPronto ? "Tudo pronto: a IA já pode atender seus clientes." : ""}
          </p>
        </header>

        <ol className="grid gap-(--space-4) md:grid-cols-3">
          {passos.map((passo, i) => {
            const pronto = feito[passo.id];
            return (
              <li key={passo.id} className="flex">
                <Card
                  role="button"
                  tabIndex={0}
                  aria-label={`Passo ${i + 1}: ${passo.titulo}. ${pronto ? "Configurado" : "Pendente"}`}
                  onClick={() => setAberto(passo.id)}
                  onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); setAberto(passo.id); } }}
                  className={`flex w-full cursor-pointer flex-col gap-(--space-4) transition-colors hover:border-success ${pronto ? "border-success! bg-success/10!" : ""}`}
                >
                  <div className="flex items-center gap-(--space-3)">
                    <span
                      aria-hidden="true"
                      className={`grid size-(--control-md) shrink-0 place-items-center rounded-full text-sm font-bold ${pronto ? "bg-success text-success-foreground" : "bg-success/15 text-success"}`}
                    >
                      {pronto ? <CheckCircle2 className="size-(--space-5)" /> : i + 1}
                    </span>
                    <h2 className="min-w-0 text-base font-semibold text-foreground">{passo.titulo}</h2>
                  </div>
                  <p className="flex-1 text-sm text-muted-foreground">{passo.descricao}</p>
                  <Badge variant={pronto ? "success" : "warning"} className="self-start">{pronto ? "Configurado" : "Pendente"}</Badge>
                </Card>
              </li>
            );
          })}
        </ol>

        {atalhos.length ? (
          <nav aria-label="Outros atalhos" className="flex flex-wrap items-center gap-(--space-4) text-sm text-muted-foreground">
            <span>Depois, se quiser:</span>
            {atalhos.map((a) => (
              <Link key={a.to} to={a.to} className="font-medium text-primary underline underline-offset-4 hover:no-underline">{a.rotulo}</Link>
            ))}
          </nav>
        ) : null}
      </div>

      <ChavesDialog aberto={aberto === "ia"} aoFechar={() => setAberto(null)} />
      {aberto === "assistente" ? <CriarAssistenteDialog aoFechar={() => setAberto(null)} /> : null}
      <CanaisDialog
        aberto={aberto === "canais"}
        aoFechar={() => setAberto(null)}
        canais={canais}
        agentes={(agentes.data ?? []).map((a) => ({ id: a.id, name: a.name }))}
        rotas={passos.find((p) => p.id === "canais")?.rotas ?? []}
      />
    </DashboardShell>
  );
}
