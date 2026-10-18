import type { ReactNode } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Card largo do dashboard, ainda sem conteúdo definido: recebe título, subtítulo
 * e o que for escolhido como funcionalidade. Sem children, mostra o aviso de vazio.
 */
export function QuickPanel({
  title = "Novo card",
  subtitle = "Escolha as informações que vão aparecer aqui",
  children,
}: {
  title?: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <Card className="flex h-full min-h-[200px] flex-col rounded-lg border-border bg-card/40 shadow-sm backdrop-blur-xl">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
      </CardHeader>
      <CardContent className="min-h-0 flex-1">
        {children ?? (
          <div className="grid h-full min-h-[180px] place-items-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
            Nada por aqui ainda — escolha o que este card vai mostrar.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
