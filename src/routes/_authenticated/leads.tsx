import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LayoutList, Pencil, Plus, Search, Trash2, TriangleAlert } from "lucide-react";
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
      { name: "description", content: "Leads captados no WhatsApp, ligações e reuniões." },
      { property: "og:title", content: "Leads — Omniasyn" },
      { property: "og:description", content: "Leads captados no WhatsApp, ligações e reuniões." },
    ],
  }),
  component: LeadsPage,
});

const ORIGEM: Record<string, string> = { whatsapp: "WhatsApp", ligacao: "Ligação", reuniao: "Reunião" };

function LeadsPage() {
  const qc = useQueryClient();
  const listar = useServerFn(listarLeads);
  const excluir = useServerFn(excluirLead);
  const q = useQuery({ queryKey: ["leads"], queryFn: () => listar() });
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("todos");
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<Lead | null>(null);
  const [estruturaAberta, setEstruturaAberta] = useState(false);
  const obterEstrutura = useServerFn(obterEstruturaLeads);
  const est = useQuery({ queryKey: ["leads-estrutura"], queryFn: () => obterEstrutura() });
  const statusLista = est.data?.status ?? STATUS_LEAD.map((x) => ({ ...x }));

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (q.data?.leads ?? []).filter(
      (l) =>
        (status === "todos" || l.status === status) &&
        (!t || [l.nome, l.email, l.telefone, l.whatsapp, l.anotacao].some((v) => v?.toLowerCase().includes(t))),
    );
  }, [q.data, busca, status]);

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
              Contatos salvos a partir do WhatsApp, ligações e reuniões.
            </p>
          </div>
          <div className="flex gap-2">
          <Button variant="outline" onClick={() => setEstruturaAberta(true)}>
            <LayoutList className="h-4 w-4" /> Organizar estrutura
          </Button>
          <Button
            onClick={() => {
              setEditando(null);
              setAberto(true);
            }}
          >
            <Plus className="h-4 w-4" /> Novo lead
          </Button>
          </div>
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
            <Input className="pl-9" placeholder="Buscar por nome, e-mail, número..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-44">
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
              <p className="p-8 text-center text-sm text-muted-foreground">Nenhum lead encontrado.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-3">Nome</th>
                    <th className="p-3">Número</th>
                    <th className="p-3">E-mail</th>
                    <th className="p-3">WhatsApp</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Anotação</th>
                    <th className="p-3">Origem</th>
                    <th className="p-3" />
                  </tr>
                </thead>
                <tbody>
                  {lista.map((l) => (
                    <tr key={l.id} className="border-b border-border/60 last:border-0">
                      <td className="p-3 font-medium text-foreground">{l.nome ?? "—"}</td>
                      <td className="p-3 font-mono text-xs">{l.telefone ?? "—"}</td>
                      <td className="p-3">{l.email ?? "—"}</td>
                      <td className="p-3 font-mono text-xs">{l.whatsapp ?? "—"}</td>
                      <td className="p-3">
                        <Badge variant="secondary">{statusLista.find((s) => s.id === l.status)?.nome ?? l.status}</Badge>
                      </td>
                      <td className="max-w-56 truncate p-3 text-muted-foreground" title={l.anotacao ?? ""}>
                        {l.anotacao ?? "—"}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {ORIGEM[l.origem ?? ""] ?? "Manual"}
                        <br />
                        {new Date(l.created_at).toLocaleDateString("pt-BR")}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Editar lead"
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
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
      <LeadDialog open={aberto} onOpenChange={setAberto} lead={editando} inicial={{ origem: "manual" }} />
      <EstruturaLeadsDialog open={estruturaAberta} onOpenChange={setEstruturaAberta} status={statusLista} />
    </DashboardShell>
  );
}
