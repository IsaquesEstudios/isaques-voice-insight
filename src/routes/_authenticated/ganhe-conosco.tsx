import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Copy, Link2, Loader2, MousePointerClick, Plus, Trash2, UserCheck, Users, Wallet } from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { MetricCard } from "@/components/dashboard/metric-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getStripeEnvironment } from "@/lib/stripe";
import { COMISSAO_AFILIADO } from "@/lib/planos";
import { criarLinkAfiliado, excluirLinkAfiliado, getPainelAfiliado } from "@/lib/afiliados.functions";

export const Route = createFileRoute("/_authenticated/ganhe-conosco")({
  head: () => ({
    meta: [
      { title: "Ganhe conosco — Afiliados Omniasyn" },
      { name: "description", content: "Indique a Omniasyn, acompanhe seus indicados e sua comissão recorrente." },
      { property: "og:title", content: "Ganhe conosco — Afiliados Omniasyn" },
      { property: "og:description", content: "Seus links de indicação, indicados ativos e ganhos estimados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GanheConoscoPage,
});

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function ambiente() {
  try {
    return getStripeEnvironment();
  } catch {
    return "live" as const;
  }
}

function GanheConoscoPage() {
  const qc = useQueryClient();
  const painelFn = useServerFn(getPainelAfiliado);
  const criarFn = useServerFn(criarLinkAfiliado);
  const excluirFn = useServerFn(excluirLinkAfiliado);
  const [rotulo, setRotulo] = useState("");

  const painel = useQuery({
    queryKey: ["painel-afiliado"],
    queryFn: () => painelFn({ data: { environment: ambiente() } }),
  });

  const criar = useMutation({
    mutationFn: () => criarFn({ data: { rotulo } }),
    onSuccess: () => {
      setRotulo("");
      toast.success("Link criado!");
      qc.invalidateQueries({ queryKey: ["painel-afiliado"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => excluirFn({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["painel-afiliado"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const urlDo = (codigo: string) =>
    `${typeof window !== "undefined" ? window.location.origin : "https://app.omniasyn.com"}/?ref=${codigo}`;

  const copiar = async (codigo: string) => {
    await navigator.clipboard.writeText(urlDo(codigo));
    toast.success("Link copiado!");
  };

  const d = painel.data;

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Ganhe conosco</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Indique a Omniasyn e receba {Math.round(COMISSAO_AFILIADO * 100)}% de cada mensalidade enquanto seu indicado
            continuar assinando.
          </p>
        </div>

        {d?.pendenteSql ? (
          <Card className="border-destructive/40 bg-destructive/10">
            <CardContent className="py-4 text-sm text-foreground">
              As tabelas de afiliados ainda não existem no banco externo. Rode o arquivo
              <code className="mx-1">20261001_afiliados_assinaturas.sql</code> no SQL Editor.
            </CardContent>
          </Card>
        ) : null}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Cadastros" value={String(d?.totais.cadastros ?? 0)} delta={null} hint="Pessoas que entraram pelo seu link" icon={Users} />
          <MetricCard label="Assinantes ativos" value={String(d?.totais.ativos ?? 0)} delta={null} hint="Pagando em dia" icon={UserCheck} />
          <MetricCard label="Ganho mensal estimado" value={brl(d?.totais.comissaoMensal ?? 0)} delta={null} hint="Com base nos ativos" icon={Wallet} />
          <MetricCard label="Cliques nos links" value={String(d?.totais.cliques ?? 0)} delta={null} hint="Acessos aos seus convites" icon={MousePointerClick} />
        </section>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Recebimento estimado</CardTitle>
            <p className="text-xs text-muted-foreground">Últimos 6 meses e projeção dos próximos 3</p>
          </CardHeader>
          <CardContent>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={d?.grafico ?? []} margin={{ left: 0, right: 8, top: 8 }}>
                  <defs>
                    <linearGradient id="gAfiliado" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `R$${v}`} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip
                    formatter={(v: number) => [brl(v), "Comissão"]}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="valor" stroke="var(--primary)" strokeWidth={2} fill="url(#gAfiliado)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Seus links de convite</CardTitle>
            <p className="text-xs text-muted-foreground">
              Crie um link para cada pessoa ou canal e veja quem se cadastrou por cada um.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (rotulo.trim()) criar.mutate();
              }}
            >
              <Input
                value={rotulo}
                onChange={(e) => setRotulo(e.target.value)}
                placeholder="Para quem é este link? Ex: João, Grupo de clientes"
                maxLength={80}
              />
              <Button type="submit" disabled={!rotulo.trim() || criar.isPending}>
                {criar.isPending ? <Loader2 className="animate-spin" /> : <Plus />}Criar link
              </Button>
            </form>

            {painel.isLoading ? (
              <div className="h-16 animate-pulse rounded-xl bg-foreground/10" />
            ) : (
              <div className="space-y-2">
                {(d?.links ?? []).map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-foreground/[0.04] p-3">
                    <Link2 className="h-4 w-4 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">{l.rotulo}</p>
                      <p className="truncate text-xs text-muted-foreground">{urlDo(l.codigo)}</p>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {l.cliques} cliques · {l.cadastros} cadastros · {l.ativos} ativos
                    </span>
                    <Button size="sm" variant="outline" onClick={() => copiar(l.codigo)}>
                      <Copy />Copiar
                    </Button>
                    {(d?.links.length ?? 0) > 1 ? (
                      <Button size="icon" variant="ghost" aria-label="Excluir link" onClick={() => excluir.mutate(l.id)}>
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Seus indicados</CardTitle>
          </CardHeader>
          <CardContent>
            {(d?.indicados.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Ninguém se cadastrou pelos seus links ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Pessoa</th>
                      <th className="py-2 pr-3 font-medium">Link</th>
                      <th className="py-2 pr-3 font-medium">Plano</th>
                      <th className="py-2 pr-3 font-medium">Situação</th>
                      <th className="py-2 pr-3 font-medium">Comissão/mês</th>
                      <th className="py-2 font-medium">Cadastro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d!.indicados.map((i) => (
                      <tr key={i.id} className="border-b border-border/50">
                        <td className="py-2 pr-3">
                          <p className="font-medium text-foreground">{i.nome || "—"}</p>
                          <p className="text-xs text-muted-foreground">{i.email}</p>
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">{i.link}</td>
                        <td className="py-2 pr-3">{i.plano}</td>
                        <td className="py-2 pr-3">
                          {i.status === "ativo" ? (
                            <Badge className="bg-success/15 text-success hover:bg-success/15">Ativo</Badge>
                          ) : i.status === "cancelado" ? (
                            <Badge variant="outline" className="text-destructive">Cancelado</Badge>
                          ) : (
                            <Badge variant="outline">Sem assinatura</Badge>
                          )}
                        </td>
                        <td className="py-2 pr-3">{brl(i.comissaoMensal)}</td>
                        <td className="py-2 text-muted-foreground">{new Date(i.createdAt).toLocaleDateString("pt-BR")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
