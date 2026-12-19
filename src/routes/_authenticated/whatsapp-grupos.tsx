import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Info, Loader2, Plus, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { RedesSociaisFaixa, WhatsappNavegacao } from "@/components/whatsapp/whatsapp-navegacao";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/design-system/the-cozy-codex-533835";
import { translateError } from "@/lib/error-messages";
import { AVISO_ELEGIBILIDADE, LIMITES_GRUPO } from "@/lib/whatsapp-grupos";
import { criarGrupoWhatsapp, listarGruposWhatsapp, obterConviteGrupoWhatsapp } from "@/lib/whatsapp-grupos.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";

export const Route = createFileRoute("/_authenticated/whatsapp-grupos")({
  head: () => ({
    meta: [
      { title: "Grupos do WhatsApp — Omniasyn" },
      { name: "description", content: "Crie grupos no número oficial do WhatsApp e compartilhe o convite." },
      { property: "og:title", content: "Grupos do WhatsApp — Omniasyn" },
      { property: "og:description", content: "Crie grupos no número oficial do WhatsApp e compartilhe o convite." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GruposPage,
});

function GruposPage() {
  const queryClient = useQueryClient();
  const listarNumeros = useServerFn(listarNumerosWhatsapp);
  const listar = useServerFn(listarGruposWhatsapp);
  const criarFn = useServerFn(criarGrupoWhatsapp);
  const conviteFn = useServerFn(obterConviteGrupoWhatsapp);

  const [numeroId, setNumeroId] = useState("");
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [aprovar, setAprovar] = useState(false);
  const [erroCriacao, setErroCriacao] = useState<string | null>(null);

  const numeros = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listarNumeros() });
  const listaNumeros = numeros.data ?? [];
  const rotulo = (n: (typeof listaNumeros)[number]) => n.nome?.trim() || n.display_phone_number || n.phone_number_id;

  useEffect(() => {
    if (!numeroId && listaNumeros[0]) setNumeroId(listaNumeros[0].phone_number_id);
  }, [listaNumeros, numeroId]);

  const chave = ["whatsapp-grupos", numeroId];
  const grupos = useQuery({
    queryKey: chave,
    queryFn: () => listar({ data: { phoneNumberId: numeroId } }),
    enabled: !!numeroId,
    retry: false,
  });
  const lista = grupos.data?.ok ? grupos.data.grupos : [];
  const erroLista = grupos.data && !grupos.data.ok ? grupos.data.erro : null;

  const criar = useMutation({
    mutationFn: () =>
      criarFn({
        data: {
          phoneNumberId: numeroId,
          nome: nome.trim(),
          ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
          aprovarEntrada: aprovar,
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) return setErroCriacao(r.erro);
      toast.success("Grupo solicitado à Meta. Ele aparece na lista em alguns segundos.");
      setAberto(false);
      setNome("");
      setDescricao("");
      setAprovar(false);
      setTimeout(() => queryClient.invalidateQueries({ queryKey: chave }), 3000);
    },
    onError: (e) => setErroCriacao(translateError(e)),
  });

  const copiar = useMutation({
    mutationFn: (grupoId: string) => conviteFn({ data: { phoneNumberId: numeroId, grupoId } }),
    onSuccess: async (r) => {
      if (!r.ok) return void toast.error(r.erro);
      try {
        await navigator.clipboard.writeText(r.link);
        toast.success("Convite copiado. Envie para quem deve entrar no grupo.");
      } catch {
        toast.message("Convite do grupo", { description: r.link });
      }
    },
    onError: (e) => toast.error(translateError(e)),
  });

  return (
    <DashboardShell>
      <div className="w-full min-w-0 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Grupos</h1>
            <p className="mt-1 text-sm text-muted-foreground">Crie grupos no número oficial e convide as pessoas pelo link.</p>
          </div>
          <Button
            disabled={!numeroId}
            onClick={() => {
              setErroCriacao(null);
              setAberto(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Criar grupo
          </Button>
        </div>

        <RedesSociaisFaixa navegacao={<WhatsappNavegacao />}>
          <div className="redes-sociais-seletor">
            <Label>Número de WhatsApp</Label>
            <Select value={numeroId} onValueChange={setNumeroId}>
              <SelectTrigger aria-label="Número de WhatsApp"><SelectValue placeholder="Escolha um número" /></SelectTrigger>
              <SelectContent>{listaNumeros.map((n) => <SelectItem key={n.id} value={n.phone_number_id}>{rotulo(n)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </RedesSociaisFaixa>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            {AVISO_ELEGIBILIDADE} Cada grupo aceita até {LIMITES_GRUPO.participantes} participantes e ninguém é adicionado direto: as pessoas entram pelo convite.
          </AlertDescription>
        </Alert>

        {listaNumeros.length === 0 && !numeros.isLoading ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">Conecte um número de WhatsApp para criar grupos.</CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-primary" />Grupos deste número</CardTitle>
                <CardDescription>Lista lida direto da Meta.</CardDescription>
              </div>
              <Button variant="outline" size="sm" disabled={!numeroId || grupos.isFetching} onClick={() => grupos.refetch()}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Atualizar
              </Button>
            </CardHeader>
            <CardContent>
              {grupos.isLoading ? (
                <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : erroLista ? (
                <p role="alert" className="text-sm text-destructive">{erroLista}</p>
              ) : grupos.isError ? (
                <p role="alert" className="text-sm text-destructive">{translateError(grupos.error)}</p>
              ) : lista.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Nenhum grupo criado neste número.</p>
              ) : (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {lista.map((g) => (
                    <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{g.nome}</p>
                        {g.criadoEm ? <p className="text-xs text-muted-foreground">Criado em {new Date(g.criadoEm).toLocaleDateString("pt-BR")}</p> : null}
                      </div>
                      <Button variant="outline" size="sm" disabled={copiar.isPending} onClick={() => copiar.mutate(g.id)}>
                        <Copy className="mr-2 h-4 w-4" />
                        Copiar convite
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar grupo</DialogTitle>
            <DialogDescription>O grupo é criado pela Meta no número selecionado e recebe um link de convite.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="grupo-nome">Nome do grupo</Label>
              <Input id="grupo-nome" value={nome} maxLength={LIMITES_GRUPO.nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grupo-descricao">Descrição (opcional)</Label>
              <Textarea id="grupo-descricao" rows={3} value={descricao} maxLength={LIMITES_GRUPO.descricao} onChange={(e) => setDescricao(e.target.value)} />
            </div>
            <label htmlFor="grupo-aprovar" className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
              <span>
                <span className="block text-sm font-medium text-foreground">Aprovar cada entrada</span>
                <span className="block text-xs text-muted-foreground">Quem abrir o convite fica aguardando a sua aprovação.</span>
              </span>
              <Switch id="grupo-aprovar" checked={aprovar} onChange={(e) => setAprovar(e.target.checked)} />
            </label>
            {erroCriacao ? <p role="alert" className="text-sm text-destructive">{erroCriacao}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button disabled={!nome.trim() || criar.isPending} onClick={() => { setErroCriacao(null); criar.mutate(); }}>
              {criar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Criar grupo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
