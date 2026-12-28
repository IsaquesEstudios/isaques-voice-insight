import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Loader2, Plus } from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { CampanhaIaDetalhe, CAMPANHAS_KEY, esperaDaCampanha, SITUACAO_CAMPANHA } from "@/components/ligacao/campanha-ia-detalhe";
import { CampanhaIaForm } from "@/components/ligacao/campanha-ia-form";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { translateError } from "@/lib/error-messages";
import { lerCampanha, listarCampanhas } from "@/lib/ligacao.functions";
import { moedaVoz } from "@/lib/voz-tarifas";

export const Route = createFileRoute("/_authenticated/campanhas")({
  head: () => ({
    meta: [
      { title: "Campanhas — Omniasyn" },
      { name: "description", content: "A IA liga para a sua lista com um propósito e traz o resumo de cada conversa." },
      { property: "og:title", content: "Campanhas — Omniasyn" },
      { property: "og:description", content: "A IA liga para a sua lista com um propósito e traz o resumo de cada conversa." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CampanhasPage,
});

const NOVA = "nova";

function EditarCampanha({ id, onSalva, onCancelar }: { id: string; onSalva: (id: string) => void; onCancelar: () => void }) {
  // Sem cache: o formulário precisa abrir com o que está salvo agora.
  const q = useQuery({ queryKey: ["campanha-ia-editar", id], queryFn: () => lerCampanha({ data: { id } }), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  if (q.isLoading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Abrindo a campanha</p>;
  if (!q.data) return (
    <div className="space-y-3">
      <p role="alert" className="text-sm">Não foi possível abrir a campanha para editar. {q.error ? translateError(q.error) : ""}</p>
      <Button variant="outline" size="sm" onClick={onCancelar}>Voltar</Button>
    </div>
  );
  return <CampanhaIaForm editar={q.data} onCancelar={onCancelar} onSalva={onSalva} />;
}

function CampanhasPage() {
  const cliente = useQueryClient();
  /** Vazio = lista; "nova" = formulário; outro valor = campanha aberta. */
  const [aberta, setAberta] = useState("");
  const [editando, setEditando] = useState(false);
  const abrir = (id: string) => { setEditando(false); setAberta(id); };
  const salva = (id: string) => { void cliente.invalidateQueries({ queryKey: CAMPANHAS_KEY }); abrir(id); };
  const q = useQuery({ queryKey: CAMPANHAS_KEY, queryFn: () => listarCampanhas(), refetchInterval: 10_000 });
  const campanhas = q.data ?? [];
  const campanha = campanhas.find((c) => c.id === aberta);

  return (
    <DashboardShell>
      <div className="w-full min-w-0 space-y-6">
        <LigacoesNav />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{aberta === NOVA ? "Nova campanha" : editando ? "Editar campanha" : "Campanhas"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">A IA liga para a sua lista com um propósito e traz o resumo de cada conversa.</p>
          </div>
          {aberta
            ? <Button variant="outline" onClick={() => abrir("")}><ArrowLeft className="mr-2 h-4 w-4" />Todas as campanhas</Button>
            : <Button onClick={() => abrir(NOVA)}><Plus className="mr-2 h-4 w-4" />Nova campanha</Button>}
        </div>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardContent className="pt-6">
            {aberta === NOVA ? (
              <CampanhaIaForm key={NOVA} onCancelar={() => abrir("")} onSalva={salva} />
            ) : editando ? (
              <EditarCampanha key={aberta} id={aberta} onCancelar={() => setEditando(false)} onSalva={salva} />
            ) : aberta && campanha ? (
              <CampanhaIaDetalhe key={campanha.id} campanha={campanha} onEditar={() => setEditando(true)} />
            ) : q.isLoading || (aberta && q.isFetching) ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando campanhas</p>
            ) : q.isError ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm">Não foi possível carregar as campanhas. {translateError(q.error)}</p>
                <Button variant="outline" size="sm" onClick={() => void q.refetch()}>Tentar novamente</Button>
              </div>
            ) : !campanhas.length ? (
              <div className="space-y-1 py-6 text-center">
                <p className="font-medium">Nenhuma campanha ainda</p>
                <p className="text-sm text-muted-foreground">Importe uma lista, escreva o propósito e a IA faz as ligações nos horários que você escolher.</p>
              </div>
            ) : (
              <ul className="-mx-2 divide-y divide-border">
                {campanhas.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => abrir(c.id)} className="flex w-full items-center gap-4 rounded-lg px-2 py-3 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{c.nome}</span>
                        <span className="block text-sm text-muted-foreground">{SITUACAO_CAMPANHA[c.status]}. {c.total - c.na_fila} de {c.total} finalizados, {c.cumpridos} com objetivo cumprido, {moedaVoz(c.custo)}</span>
                        {esperaDaCampanha(c) ? <span className="block text-sm">{esperaDaCampanha(c)}</span> : null}
                        {c.motivo ? <span className="block text-sm text-destructive">{c.motivo}</span> : null}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
