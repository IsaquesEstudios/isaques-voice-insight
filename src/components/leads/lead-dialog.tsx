import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, UserPlus } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buscarLead, obterEstruturaLeads, salvarLead, STATUS_LEAD, type Lead, type LeadInput } from "@/lib/leads.functions";
import { translateError } from "@/lib/error-messages";

export type LeadInicial = Omit<LeadInput, "id">;

const vazio = { nome: "", telefone: "", email: "", whatsapp: "", status: "novo", anotacao: "", origem: "" };

/** Popup único para criar/editar lead. Com `lead` edita; senão procura um existente pelos dados iniciais. */
export function LeadDialog({
  open,
  onOpenChange,
  inicial,
  lead,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  inicial?: LeadInicial;
  lead?: Lead | null;
}) {
  const qc = useQueryClient();
  const buscar = useServerFn(buscarLead);
  const salvar = useServerFn(salvarLead);
  const obterEstrutura = useServerFn(obterEstruturaLeads);
  const est = useQuery({ queryKey: ["leads-estrutura"], queryFn: () => obterEstrutura(), enabled: open });
  const statusLista = est.data?.status ?? STATUS_LEAD.map((x) => ({ ...x }));
  const [id, setId] = useState<string | null>(null);
  const [form, setForm] = useState(vazio);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (!open) return;
    const de = (l: Partial<Lead> | LeadInicial | undefined) => ({
      nome: l?.nome ?? "",
      telefone: l?.telefone ?? "",
      email: l?.email ?? "",
      whatsapp: l?.whatsapp ?? "",
      status: l?.status ?? statusLista[0]?.id ?? "novo",
      anotacao: l?.anotacao ?? "",
      origem: l?.origem ?? "",
    });
    if (lead) {
      setId(lead.id);
      setForm(de(lead));
      return;
    }
    setId(null);
    setForm(de(inicial));
    if (!inicial?.whatsapp && !inicial?.telefone && !inicial?.email) return;
    let cancel = false;
    setCarregando(true);
    buscar({ data: { whatsapp: inicial.whatsapp, telefone: inicial.telefone, email: inicial.email } })
      .then((achado) => {
        if (cancel || !achado) return;
        setId(achado.id);
        // Mantém o que já existe e completa com o que sabemos agora.
        const base = de(achado);
        const ini = de(inicial);
        setForm({
          ...base,
          nome: base.nome || ini.nome,
          telefone: base.telefone || ini.telefone,
          email: base.email || ini.email,
          whatsapp: base.whatsapp || ini.whatsapp,
        });
      })
      .catch(() => undefined)
      .finally(() => !cancel && setCarregando(false));
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead?.id]);

  const mut = useMutation({
    mutationFn: () => salvar({ data: { ...form, id } }),
    onSuccess: () => {
      toast.success(id ? "Lead atualizado." : "Lead salvo.");
      qc.invalidateQueries({ queryKey: ["leads"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const set = (k: keyof typeof vazio) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{id ? "Editar lead" : "Salvar como lead"}</DialogTitle>
          <DialogDescription>Nenhum campo é obrigatório. Preencha o que souber.</DialogDescription>
        </DialogHeader>
        {carregando ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lead-nome">Nome</Label>
              <Input id="lead-nome" value={form.nome} onChange={set("nome")} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="lead-tel">Número</Label>
                <Input id="lead-tel" value={form.telefone} onChange={set("telefone")} placeholder="5511999998888" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lead-wa">WhatsApp</Label>
                <Input id="lead-wa" value={form.whatsapp} onChange={set("whatsapp")} placeholder="5511999998888" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-email">E-mail</Label>
              <Input id="lead-email" type="email" value={form.email} onChange={set("email")} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusLista.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-nota">Anotação</Label>
              <Textarea id="lead-nota" rows={3} value={form.anotacao} onChange={set("anotacao")} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending || carregando}>
            {mut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {id ? "Salvar alterações" : "Salvar lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
