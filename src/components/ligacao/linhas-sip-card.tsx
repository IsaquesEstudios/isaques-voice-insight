import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Server, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { translateError } from "@/lib/error-messages";
import { criarLinhaSip, deletarLinhaSip, listarLinhasSip } from "@/lib/ligacao.functions";

export const LINHAS_KEY = ["ligacao-linhas"];
const E164_RE = /^\+[1-9]\d{7,14}$/;

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

const VAZIO = { nome_identificacao: "", telefone_associado: "", sip_host: "", sip_usuario: "", sip_senha: "" };

/** Cadastro dos números (troncos SIP) usados nas ligações. */
export function LinhasSipCard() {
  const queryClient = useQueryClient();
  const [novaAberta, setNovaAberta] = useState(false);
  const [form, setForm] = useState(VAZIO);

  const linhasQuery = useQuery({ queryKey: LINHAS_KEY, queryFn: () => listarLinhasSip(), retry: false });
  const linhas = (linhasQuery.data?.ok ? linhasQuery.data.linhas : []).filter((l) => !l.do_painel);
  const erroLinhas = linhasQuery.data && !linhasQuery.data.ok ? linhasQuery.data.erro : null;

  const criar = useMutation({
    mutationFn: (payload: typeof form) => criarLinhaSip({ data: payload }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(r.mensagem);
      setNovaAberta(false);
      setForm(VAZIO);
      queryClient.invalidateQueries({ queryKey: LINHAS_KEY });
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const excluir = useMutation({
    mutationFn: (id: string) => deletarLinhaSip({ data: { id } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(r.mensagem);
      queryClient.invalidateQueries({ queryKey: LINHAS_KEY });
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const formValido =
    form.nome_identificacao.trim() &&
    E164_RE.test(normalizePhone(form.telefone_associado)) &&
    form.sip_host.trim() &&
    form.sip_usuario.trim() &&
    form.sip_senha;

  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4 text-primary" />
            Linha da sua operadora
          </CardTitle>
          <CardDescription>
            Já tem um número em outra operadora? Cadastre o tronco SIP dela para ligar e receber por aqui.
          </CardDescription>
        </div>
        <Dialog open={novaAberta} onOpenChange={setNovaAberta}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="mr-1 h-4 w-4" />
              Cadastrar linha
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cadastrar linha própria</DialogTitle>
              <DialogDescription>
                Dados do tronco fornecidos pela sua operadora.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="nome">Nome de identificação</Label>
                <Input
                  id="nome"
                  placeholder="Vendas SP"
                  value={form.nome_identificacao}
                  onChange={(e) => setForm({ ...form, nome_identificacao: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tel-assoc">Telefone associado (E.164)</Label>
                <Input
                  id="tel-assoc"
                  placeholder="+5511999998888"
                  value={form.telefone_associado}
                  onChange={(e) => setForm({ ...form, telefone_associado: e.target.value })}
                  onBlur={() =>
                    setForm((f) => ({
                      ...f,
                      telefone_associado: normalizePhone(f.telefone_associado) || f.telefone_associado,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sip-host">Host SIP</Label>
                <Input
                  id="sip-host"
                  placeholder="sip.operadora.com.br"
                  value={form.sip_host}
                  onChange={(e) => setForm({ ...form, sip_host: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sip-user">Usuário SIP</Label>
                <Input
                  id="sip-user"
                  value={form.sip_usuario}
                  onChange={(e) => setForm({ ...form, sip_usuario: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sip-pass">Senha SIP</Label>
                <Input
                  id="sip-pass"
                  type="password"
                  value={form.sip_senha}
                  onChange={(e) => setForm({ ...form, sip_senha: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={() =>
                  criar.mutate({
                    ...form,
                    telefone_associado: normalizePhone(form.telefone_associado),
                  })
                }
                disabled={!formValido || criar.isPending}
              >
                {criar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cadastrar número"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent className="space-y-3">
        {linhasQuery.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : erroLinhas ? (
          <Alert variant="destructive">
            <TriangleAlert className="h-4 w-4" />
            <AlertDescription>{erroLinhas}</AlertDescription>
          </Alert>
        ) : linhas.length === 0 ? (
          <Alert>
            <TriangleAlert className="h-4 w-4" />
            <AlertDescription>Nenhuma linha própria cadastrada.</AlertDescription>
          </Alert>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {linhas.map((linha) => (
              <li key={linha.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {linha.nome_identificacao}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {linha.telefone_associado}
                  </p>
                  {linha.livekit_trunk_id ? (
                    <p className="truncate font-mono text-[11px] text-muted-foreground/80">
                      {linha.livekit_trunk_id}
                    </p>
                  ) : null}

                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Excluir ${linha.nome_identificacao}`}
                  onClick={() => excluir.mutate(linha.id)}
                  disabled={excluir.isPending}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
