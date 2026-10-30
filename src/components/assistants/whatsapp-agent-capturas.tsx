import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2 } from "lucide-react";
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
  const colunas = Array.from(new Set([...(agente?.campos ?? []), ...itens.flatMap((i) => Object.keys(i.dados))]));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo
    ? itens.filter((i) => [i.nome ?? "", i.telefone, ...Object.values(i.dados)].some((v) => String(v).toLowerCase().includes(termo)))
    : itens;

  const exportarCsv = () => {
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Contato", "Telefone", ...colunas, "Atualizado em"].map(esc).join(";")];
    for (const i of filtrados) linhas.push([i.nome ?? "", i.telefone, ...colunas.map((c) => i.dados[c] ?? ""), new Date(i.atualizadoEm).toLocaleString("pt-BR")].map(esc).join(";"));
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
          <TabsContent value="detalhes" className="space-y-3 pt-3 text-sm">
            <p><span className="font-medium">IA começa ativa:</span> {agente?.autoAtender ? "Sim" : "Não"}</p>
            <p><span className="font-medium">Nome no topo da mensagem:</span> {agente?.assinarNome ? "Sim" : "Não"}</p>
            <p><span className="font-medium">Dados de captura:</span> {agente?.campos.length ? agente.campos.join(" · ") : "Nenhum"}</p>
            <p><span className="font-medium">Números vinculados:</span> {agente?.numeros.length ? agente.numeros.join(", ") : "Nenhum"}</p>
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
                      <th className="px-3 py-2">Contato</th>
                      <th className="px-3 py-2">Telefone</th>
                      {colunas.map((c) => <th key={c} className="px-3 py-2">{c}</th>)}
                      <th className="px-3 py-2">Atualizado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((i) => (
                      <tr key={i.id} className="border-t border-border">
                        <td className="px-3 py-2">{i.nome ?? "—"}</td>
                        <td className="px-3 py-2">{i.telefone}</td>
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
