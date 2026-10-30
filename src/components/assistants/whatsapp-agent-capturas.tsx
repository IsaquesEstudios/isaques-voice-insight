import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, ClipboardList, Download, Loader2, MessageSquare, Phone } from "lucide-react";
import { useState } from "react";

import { downloadTexto } from "@/components/assistants/whatsapp-agent-wizard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listarCapturasAgente } from "@/lib/whatsapp-ai.functions";

export type AgenteResumo = { id: string; name: string; area: string; campos: string[]; numeros: string[]; autoAtender: boolean; assinarNome: boolean };

export function AgentCapturasDialog({ agente, onClose, onEditar }: { agente: AgenteResumo | null; onClose: () => void; onEditar: () => void }) {
  const listar = useServerFn(listarCapturasAgente);
  const [busca, setBusca] = useState("");
  const capturas = useQuery({
    queryKey: ["whatsapp-agent-capturas", agente?.id],
    queryFn: () => listar({ data: { agentId: agente!.id } }),
    enabled: Boolean(agente),
  });
  const itens = capturas.data?.itens ?? [];
  const campos = (agente?.campos ?? []).filter((c) => c.trim());
  const colunas = campos.length ? campos : Array.from(new Set(itens.flatMap((i) => Object.keys(i.dados))));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo
    ? itens.filter((i) => colunas.map((c) => i.dados[c] ?? "").some((v) => String(v).toLowerCase().includes(termo)))
    : itens;

  const exportarCsv = () => {
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [[...colunas, "Atualizado em"].map(esc).join(";")];
    for (const i of filtrados) linhas.push([...colunas.map((c) => i.dados[c] ?? ""), new Date(i.atualizadoEm).toLocaleString("pt-BR")].map(esc).join(";"));
    downloadTexto("\uFEFF" + linhas.join("\n"), `capturas-${(agente?.name ?? "assistente").replace(/\s+/g, "-").toLowerCase()}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <Dialog open={Boolean(agente)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>{agente?.name}</DialogTitle><DialogDescription>Gemini · {agente?.area}</DialogDescription></DialogHeader>
        <Tabs defaultValue="capturas">
          <TabsList>
            <TabsTrigger value="detalhes">Detalhes</TabsTrigger>
            <TabsTrigger value="capturas">Capturas <Badge variant="secondary" className="ml-1.5">Beta</Badge></TabsTrigger>
          </TabsList>
          <TabsContent value="detalhes" className="space-y-4 pt-3">
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground">
                  <Bot className="size-4 shrink-0" />
                  <span className="truncate">IA começa ativa</span>
                </div>
                <span className="shrink-0">{agente?.autoAtender ? <Badge>Sim</Badge> : <Badge variant="outline">Não</Badge>}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground">
                  <MessageSquare className="size-4 shrink-0" />
                  <span className="truncate">Nome no topo da mensagem</span>
                </div>
                <span className="shrink-0">{agente?.assinarNome ? <Badge>Sim</Badge> : <Badge variant="outline">Não</Badge>}</span>
              </div>
              <div className="flex items-start justify-between gap-3 border-t border-border px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5 pt-0.5 text-sm text-muted-foreground">
                  <ClipboardList className="size-4 shrink-0" />
                  <span className="truncate">Dados de captura</span>
                </div>
                <span className="flex flex-wrap justify-end gap-1.5">
                  {agente?.campos.length ? agente.campos.map((c) => <Badge key={c} variant="secondary">{c}</Badge>) : <Badge variant="outline">Nenhum</Badge>}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3 border-t border-border px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5 pt-0.5 text-sm text-muted-foreground">
                  <Phone className="size-4 shrink-0" />
                  <span className="truncate">Números vinculados</span>
                </div>
                <span className="flex flex-wrap justify-end gap-1.5 text-sm">
                  {agente?.numeros.length ? agente.numeros.map((n) => <Badge key={n} variant="outline">{n}</Badge>) : <Badge variant="outline">Nenhum</Badge>}
                </span>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={onEditar}>Editar assistente</Button>
          </TabsContent>
          <TabsContent value="capturas" className="space-y-3 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-xs" placeholder="Buscar contato ou dado" aria-label="Buscar capturas" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <Button variant="outline" size="sm" disabled={!filtrados.length} onClick={exportarCsv}><Download />Baixar planilha</Button>
            </div>
            {capturas.data?.aviso ? <p className="text-sm text-destructive">{capturas.data.aviso}</p> : null}
            {capturas.isLoading ? (
              <div className="flex items-center py-10 text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Carregando...</div>
            ) : capturas.error ? (
              <p className="text-sm text-destructive">{(capturas.error as Error).message}</p>
            ) : !filtrados.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Nenhum dado capturado ainda.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      {colunas.map((c) => <th key={c} className="px-3 py-2">{c}</th>)}
                      <th className="px-3 py-2">Atualizado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((i) => (
                      <tr key={i.id} className="border-t border-border">
                        {colunas.map((c) => <td key={c} className="px-3 py-2">{i.dados[c] || "—"}</td>)}
                        <td className="px-3 py-2 text-xs text-muted-foreground">{new Date(i.atualizadoEm).toLocaleString("pt-BR")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
