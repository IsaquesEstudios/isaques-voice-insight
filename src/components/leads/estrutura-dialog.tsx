import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { salvarEstruturaLeads, type StatusLead } from "@/lib/leads.functions";
import { translateError } from "@/lib/error-messages";

export function EstruturaLeadsDialog({
  open,
  onOpenChange,
  status,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  status: StatusLead[];
}) {
  const qc = useQueryClient();
  const salvar = useServerFn(salvarEstruturaLeads);
  const [lista, setLista] = useState<StatusLead[]>([]);
  const [nova, setNova] = useState("");

  useEffect(() => {
    if (open) setLista(status.map((s) => ({ ...s })));
  }, [open, status]);

  const mover = (i: number, d: number) =>
    setLista((l) => {
      const n = [...l];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });

  const adicionar = () => {
    const nome = nova.trim();
    if (!nome) return;
    setLista((l) => [...l, { id: `tag_${Date.now().toString(36)}`, nome }]);
    setNova("");
  };

  const mut = useMutation({
    mutationFn: () => salvar({ data: { status: lista.filter((s) => s.nome.trim()) } }),
    onSuccess: () => {
      toast.success("Estrutura salva.");
      qc.invalidateQueries({ queryKey: ["leads-estrutura"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(translateError(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Organizar estrutura</DialogTitle>
          <DialogDescription>Crie, renomeie, reordene ou exclua as etiquetas aplicadas aos leads.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {lista.map((s, i) => (
            <div key={s.id} className="flex items-center gap-1">
              <Input
                value={s.nome}
                maxLength={40}
                onChange={(e) => setLista((l) => l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))}
              />
              <Button size="icon" variant="ghost" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label="Descer" disabled={i === lista.length - 1} onClick={() => mover(i, 1)}>
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Excluir etiqueta"
                disabled={lista.length <= 1}
                onClick={() => setLista((l) => l.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <Input
              placeholder="Nova etiqueta"
              value={nova}
              maxLength={40}
              onChange={(e) => setNova(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && adicionar()}
            />
            <Button variant="outline" onClick={adicionar}>
              <Plus className="h-4 w-4" /> Adicionar
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending}>
            {mut.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Salvar estrutura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
