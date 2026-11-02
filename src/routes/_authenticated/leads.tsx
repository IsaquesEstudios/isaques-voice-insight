import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LayoutList, Pencil, Search, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { LeadDialog } from "@/components/leads/lead-dialog";
import { EstruturaLeadsDialog } from "@/components/leads/estrutura-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { excluirLead, listarLeads, obterEstruturaLeads, STATUS_LEAD, type Lead } from "@/lib/leads.functions";
import { translateError } from "@/lib/error-messages";

export const Route = createFileRoute("/_authenticated/leads")({
  head: () => ({
    meta: [
      { title: "Leads — Omniasyn" },
      { name: "description", content: "Leads captados pelos atendentes de IA." },
      { property: "og:title", content: "Leads — Omniasyn" },
      { property: "og:description", content: "Leads captados pelos atendentes de IA." },
    ],
  }),
  component: LeadsPage,
});

const ORIGEM: Record<string, string> = { whatsapp: "WhatsApp", site: "Site", ligacao: "Ligação", reuniao: "Reunião" };

function LeadsPage() {
  const qc = useQueryClient();
  const listar = useServerFn(listarLeads);
  const excluir = useServerFn(excluirLead);
  const q = useQuery({ queryKey: ["leads"], queryFn: () => listar() });
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("todos");
  const [agente, setAgente] = useState("todos");
  const [canal, setCanal] = useState("todos");
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Lead | null>(null);
  const [estruturaAberta, setEstruturaAberta] = useState(false);
  const obterEstrutura = useServerFn(obterEstruturaLeads);
  const est = useQuery({ queryKey: ["leads-estrutura"], queryFn: () => obterEstrutura() });
  const statusLista = est.data?.status ?? STATUS_LEAD.map((x) => ({ ...x }));

  const agentes = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of q.data?.leads ?? []) if (l.agente_id) m.set(l.agente_id, l.agente_nome ?? "Atendente");
    return [...m.entries()];
  }, [q.data]);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data?.leads ?? []).filter(
      (l) =>
        (status === "todos" || l.status === status) &&
        (agente === "todos" || l.agente_id === agente) &&
        (canal === "todos" || l.origem === canal) &&
        (!t ||
          [l.nome, l.email, l.telefone, l.whatsapp, l.anotacao, ...Object.values(l.dados ?? {})].some((v) =>
            String(v ?? "").toLowerCase().includes(t),
          )),
    );
  }, [q.data, busca, status, agente, canal]);

  const del = useMutation({
    mutationFn: (id: string) => excluir({ data: { id } }),
    onSuccess: () => {
      toast.success("Lead excluído.");
      qc.invalidateQueries({ queryKey: ["leads"] });
    },
    onError: (e) => toast.error(translateError(e)),
  });

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Leads</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Contatos captados automaticamente pelos seus atendentes de IA no WhatsApp, site, ligações e reuniões.
            </p>
          </div>
          <Button variant="outline" onClick={() => setEstruturaAberta(true)}>
            <LayoutList className="h-4 w-4" /> Organizar estrutura
          </Button>
        </div>

        {q.data?.aviso ? (
          <Alert>
            <TriangleAlert className="h-4 w-4" />
            <AlertDescription>{q.data.aviso}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Buscar por nome, e-mail, número ou dado capturado..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <Select value={agente} onValueChange={setAgente}>
            <SelectTrigger className="w-48" aria-label="Filtrar por atendente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os atendentes</SelectItem>
              {agentes.map(([id, nome]) => (
                <SelectItem key={id} value={id}>
                  {nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={canal} onValueChange={setCanal}>
            <SelectTrigger className="w-44" aria-label="Filtrar por local">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os locais</SelectItem>
              {Object.entries(ORIGEM).map(([id, nome]) => (
                <SelectItem key={id} value={id}>
                  {nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-44" aria-label="Filtrar por status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os status</SelectItem>
              {statusLista.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardContent className="overflow-x-auto p-0">
            {q.isLoading ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : lista.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Nenhum lead ainda. Eles aparecem aqui quando um atendente de IA coleta os dados pedidos na configuração dele.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3">Contato</th>
                    <th className="p-3">Dados capturados</th>
                    <th className="p-3">Atendente</th>
                    <th className="p-3">Local</th>
                    <th className="p-3">Status</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody>
                  {lista.map((l) => {
                    const dados = Object.entries(l.dados ?? {}).filter(([, v]) => String(v ?? "").trim());
                    return (
                      <tr key={l.id} className="border-b border-border/60 align-top last:border-0">
                        <td className="p-3">
                          <p className="font-medium text-foreground">{l.nome ?? "—"}</p>
                          <p className="font-mono text-xs text-muted-foreground">{l.whatsapp ?? l.telefone ?? ""}</p>
                          {l.email ? <p className="text-xs text-muted-foreground">{l.email}</p> : null}
                        </td>
                        <td className="max-w-md p-3">
                          {dados.length ? (
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                              {dados.map(([k, v]) => (
                                <div key={k} className="contents">
                                  <dt className="text-muted-foreground">{k}</dt>
                                  <dd className="text-foreground">{String(v)}</dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="p-3 text-xs">{l.agente_nome ?? "—"}</td>
                        <td className="p-3 text-xs text-muted-foreground">
                          <Badge variant="outline">{ORIGEM[l.origem ?? ""] ?? "Outro"}</Badge>
                          <p className="mt-1">{new Date(l.created_at).toLocaleDateString("pt-BR")}</p>
                        </td>
                        <td className="p-3">
                          <Badge variant="secondary">{statusLista.find((s) => s.id === l.status)?.nome ?? l.status}</Badge>
                        </td>
                        <td className="whitespace-nowrap p-3 text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Editar status e anotação"
                            onClick={() => {
                              setEditando(l);
                              setAberto(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Excluir lead"
                            disabled={del.isPending}
                            onClick={() => window.confirm("Excluir este lead?") && del.mutate(l.id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
      <LeadDialog open={aberto} onOpenChange={setAberto} lead={editando} />
      <EstruturaLeadsDialog open={estruturaAberta} onOpenChange={setEstruturaAberta} status={statusLista} />
    </DashboardShell>
  );
}
