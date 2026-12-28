import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PhoneIncoming, PhoneOutgoing } from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { translateError } from "@/lib/error-messages";
import { RESULTADOS_IA } from "@/lib/ligacao-ia";
import { numeroBonito } from "@/lib/voz-numero";
import { moedaVoz } from "@/lib/voz-tarifas";
import { historicoLigacoes, type LigacaoVoz } from "@/lib/voz.functions";

export const Route = createFileRoute("/_authenticated/ligacao-historico")({
  head: () => ({ meta: [{ title: "Histórico de ligações — Omniasyn" }, { name: "description", content: "Ligações feitas e recebidas, com duração e valor." }] }),
  component: HistoricoLigacoesPage,
});

const SITUACAO = { aberta: "Em andamento", encerrada: "Atendida", nao_atendida: "Não atendida" } as const;
const QUEM: Record<string, string> = { pc: "Pelo computador", ia: "Assistente de IA", recepcao: "Recebida", redirecionamento: "Redirecionada para atendente" };
const FILTROS = [["", "Todas"], ["saida", "Feitas"], ["entrada", "Recebidas"]] as const;
const duracao = (s: number) => `${Math.floor(s / 60)}min${String(s % 60).padStart(2, "0")}`;

function Linha({ l }: { l: LigacaoVoz }) {
  const Icone = l.direcao === "entrada" ? PhoneIncoming : PhoneOutgoing;
  return (
    <li className="flex items-center gap-3 py-3">
      <Icone className="h-4 w-4 shrink-0 text-primary" aria-label={l.direcao === "entrada" ? "Recebida" : "Feita"} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{l.numero ? numeroBonito(l.numero) : "Número não identificado"}</p>
        <p className="text-xs text-muted-foreground">{new Date(l.criada_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {QUEM[l.origem] ?? "Ligação"} · {SITUACAO[l.status]}</p>
        {l.objetivo ? <p className="mt-1 text-sm"><span className="font-medium">{l.resultado ? `${RESULTADOS_IA[l.resultado]}. ` : "Objetivo: "}</span>{l.resumo || l.objetivo}</p> : null}
      </div>
      <div className="shrink-0 text-right text-sm">
        <p>{l.status === "encerrada" ? duracao(l.segundos) : "—"}</p>
        <p className="text-xs text-muted-foreground">{moedaVoz(l.custo)}</p>
      </div>
    </li>
  );
}

function HistoricoLigacoesPage() {
  const fn = useServerFn(historicoLigacoes);
  const [direcao, setDirecao] = useState<"" | "saida" | "entrada">("");
  const q = useInfiniteQuery({
    queryKey: ["ligacoes-historico", direcao],
    queryFn: ({ pageParam }) => fn({ data: { ...(direcao ? { direcao } : {}), ...(pageParam ? { antesDe: pageParam } : {}) } }),
    initialPageParam: "", retry: false, refetchInterval: 30_000,
    getNextPageParam: (ultima) => (ultima.length === 50 ? ultima[49]!.criada_em : undefined),
  });
  const linhas = q.data?.pages.flat() ?? [];
  return (
    <DashboardShell>
      <div className="space-y-6">
        <LigacoesNav />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Histórico de ligações</h1>
          <p className="mt-1 text-sm text-muted-foreground">Ligações feitas e recebidas, com duração e valor cobrado.</p>
        </div>
        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardContent className="space-y-4 p-5">
            <div className="flex gap-2">
              {FILTROS.map(([v, nome]) => <Button key={v} size="sm" variant={direcao === v ? "default" : "outline"} aria-pressed={direcao === v} onClick={() => setDirecao(v)}>{nome}</Button>)}
            </div>
            {q.isLoading ? <Skeleton className="h-32 w-full" />
              : q.isError ? <p role="alert" className="text-sm text-destructive">{translateError(q.error)}</p>
                : linhas.length ? <ul className="divide-y divide-border">{linhas.map((l) => <Linha key={l.id} l={l} />)}</ul>
                  : <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma ligação por aqui ainda.</p>}
            {q.hasNextPage ? <Button variant="outline" className="w-full" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Mostrar mais</Button> : null}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
