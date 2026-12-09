import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/design-system/the-cozy-codex-533835";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { passosVisiveis } from "@/lib/primeiros-passos";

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

  return (
    <DashboardShell>
      <div className="flex w-full flex-col gap-(--space-8)">
        <header className="flex flex-col gap-(--space-2)">
          <Badge variant="success" className="self-start">Primeiros passos</Badge>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Comece por aqui</h1>
          <p className="text-sm text-muted-foreground">
            Siga os passos abaixo, na ordem, para deixar sua conta pronta para atender. Você pode voltar a esta página quando quiser pelo botão verde ao lado do sino.
          </p>
        </header>

        <ol className="grid gap-(--space-4) md:grid-cols-2 xl:grid-cols-3">
          {passos.map((passo, i) => (
            <li key={passo.id} className="flex">
              <Card className="flex w-full flex-col gap-(--space-4)">
                <div className="flex items-center gap-(--space-3)">
                  <span
                    aria-hidden="true"
                    className="grid size-(--control-md) shrink-0 place-items-center rounded-full bg-success/15 text-sm font-bold text-success"
                  >
                    {i + 1}
                  </span>
                  <h2 className="min-w-0 text-base font-semibold text-foreground">
                    <span className="sr-only">Passo {i + 1}: </span>
                    {passo.titulo}
                  </h2>
                </div>
                <p className="flex-1 text-sm text-muted-foreground">{passo.descricao}</p>
                <div className="flex flex-wrap gap-(--space-2)">
                  {passo.acoes.map((acao) => (
                    <Button key={acao.to} asChild variant="outline" size="sm">
                      <Link to={acao.to}>
                        {acao.rotulo}
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                  ))}
                </div>
              </Card>
            </li>
          ))}
        </ol>
      </div>
    </DashboardShell>
  );
}
