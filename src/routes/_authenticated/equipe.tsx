import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock, Copy, KeyRound, Loader2, Mail, MessageCircle, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import "@/components/equipe-convite.css";

import { DashboardShell } from "@/components/dashboard/shell";
import { Badge } from "@/components/ui/badge";
import { Badge as StatusBadge, Button, Card as EnvioCard, Input, Select } from "@/design-system/the-cozy-codex-533835";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { contatoEquipeSchema, convitePodeEnviar } from "@/lib/equipe-convite";
import { PAGINAS_EQUIPE, PERM_ADMIN, SECOES_EQUIPE } from "@/lib/equipe";
import { excluirMembroEquipe, gerarConviteEquipe, modelosConviteEquipe, listarEquipe, salvarMembroEquipe, type MembroEquipe } from "@/lib/equipe.functions";

export const Route = createFileRoute("/_authenticated/equipe")({
  head: () => ({
    meta: [
      { title: "Equipe — Omniasyn" },
      { name: "description", content: "Adicione colaboradores à sua conta e escolha o que cada um pode ver." },
      { property: "og:title", content: "Equipe — Omniasyn" },
      { property: "og:description", content: "Colaboradores e permissões da sua conta Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EquipePage,
});

type Form = {
  id: string | null;
  nome: string;
  funcao: string;
  email: string;
  telefone: string;
  permissoes: string[];
  secoes: string[];
  ativo: boolean;
  assinarNome: boolean;
  temAcesso: boolean;
};

const vazio: Form = { id: null, nome: "", funcao: "", email: "", telefone: "", permissoes: ["whatsapp.conversas"], secoes: ["whatsapp"], ativo: true, assinarNome: true, temAcesso: false };

function mascaraTelefone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 13);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `+${d.slice(0, 2)} ${d.slice(2)}`;
  if (d.length <= 9) return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}`;
  return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, d.length - 4)}-${d.slice(-4)}`;
}

function EquipePage() {
  const qc = useQueryClient();
  const listar = useServerFn(listarEquipe);
  const salvar = useServerFn(salvarMembroEquipe);
  const excluir = useServerFn(excluirMembroEquipe);
  const [form, setForm] = useState<Form | null>(null);
  const gerar = useServerFn(gerarConviteEquipe);
  const modelos = useServerFn(modelosConviteEquipe);
  const [acesso, setAcesso] = useState<{ id: string; nome: string; email: string; telefone: string; link: string } | null>(null);
  const [numero, setNumero] = useState("");
  const fecharAcesso = () => { setAcesso(null); setNumero(""); void qc.invalidateQueries({ queryKey: ["equipe"] }); };
  const templates = useQuery({ queryKey: ["equipe-convite-modelos"], queryFn: () => modelos(), enabled: Boolean(acesso), refetchInterval: acesso ? 15000 : false });
  const unico = templates.data?.length === 1 ? templates.data[0] : undefined;
  const numeroEnvio = numero || unico?.id || "";
  const statusModelo = templates.data?.find((n) => n.id === numeroEnvio)?.status ?? "";
  const gerarM = useMutation({
    mutationFn: ({ id, enviar = false, email = false }: { id: string; enviar?: boolean; email?: boolean }) => gerar({ data: { id, ...(enviar ? { phoneNumberId: numeroEnvio } : {}), ...(email ? { enviarEmail: true } : {}) } }),
    onSuccess: (r) => {
      setAcesso(r);
      if (r.enviadoWhatsapp) toast.success("Convite aceito pelo WhatsApp para envio.");
      if (r.enviadoEmail === "enviado") toast.success(`Convite enviado para ${r.email}.`);
      if (r.enviadoEmail === "bloqueado") toast.error("Este e-mail não recebe mais mensagens da Omniasyn. Envie o link por outro canal.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const equipe = useQuery({ queryKey: ["equipe"], queryFn: () => listar() });
  const salvarM = useMutation({
    mutationFn: (f: Form) =>
      salvar({
        data: {
          id: f.id,
          nome: f.nome,
          funcao: f.funcao,
          email: f.email,
          telefone: f.telefone,
          permissoes: f.permissoes,
          ativo: f.ativo,
          assinarNome: f.assinarNome,
        },
      }),
    onSuccess: (r) => {
      if (r.convite) { setAcesso(r.convite); setNumero(""); }
      else toast.success("Colaborador salvo.");
      setForm(null);
      qc.invalidateQueries({ queryKey: ["equipe"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const excluirM = useMutation({
    mutationFn: (id: string) => excluir({ data: { id } }),
    onSuccess: () => {
      toast.success("Colaborador removido.");
      qc.invalidateQueries({ queryKey: ["equipe"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const editar = (m: MembroEquipe) =>
    setForm({ id: m.id, nome: m.nome, funcao: m.funcao, email: m.email ?? "", telefone: m.telefone ? mascaraTelefone(m.telefone) : "", permissoes: m.permissoes, secoes: SECOES_EQUIPE.filter((sec) => sec.paginas.some((pg) => m.permissoes.includes(pg.id))).map((sec) => sec.id), ativo: m.ativo, assinarNome: m.assinar_nome, temAcesso: m.tem_acesso });

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Equipe</h1>
            <p className="mt-1 text-sm text-muted-foreground">Adicione colaboradores à sua conta e escolha quais seções cada um pode ver.</p>
          </div>
          <Button onClick={() => setForm(vazio)} disabled={equipe.data?.pendenteSql}><Plus />Adicionar colaborador</Button>
        </div>

        {equipe.isLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Carregando...</div>
        ) : equipe.error ? (
          <Card><CardContent className="p-8 text-center text-sm text-destructive">{(equipe.error as Error).message}</CardContent></Card>
        ) : equipe.data?.pendenteSql ? (
          <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">A equipe ainda não foi ativada no banco de dados. Rode o arquivo de configuração da equipe no seu banco externo.</CardContent></Card>
        ) : (equipe.data?.itens ?? []).length === 0 ? (
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex flex-col items-center gap-3 p-12 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-lg bg-primary/10 text-primary"><Users /></div>
              <p className="font-semibold">Nenhum colaborador ainda</p>
              <p className="max-w-md text-sm text-muted-foreground">Colaboradores entram no mesmo painel que você, mas só veem as seções que você liberar.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(equipe.data?.itens ?? []).map((m) => (
              <Card key={m.id} className="border-border/60 bg-card/70">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{m.nome}</p>
                      <p className="text-sm text-muted-foreground">{m.funcao}</p>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" title="Gerar novo link de acesso" aria-label="Gerar novo link de acesso" disabled={!m.tem_acesso || !m.ativo || gerarM.isPending} onClick={() => { setNumero(""); gerarM.mutate({ id: m.id }); }}><KeyRound /></Button>
                      <Button size="icon" variant="ghost" aria-label="Editar colaborador" onClick={() => editar(m)}><Pencil /></Button>
                      <Button size="icon" variant="ghost" aria-label="Remover colaborador" disabled={excluirM.isPending} onClick={() => { if (confirm(`Remover ${m.nome}? O acesso dele ao painel será apagado.`)) excluirM.mutate(m.id); }}><Trash2 /></Button>
                    </div>
                  </div>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {m.email ? <p className="truncate">{m.email}</p> : null}
                    {m.telefone ? <p>{mascaraTelefone(m.telefone)}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.permissoes.includes(PERM_ADMIN) ? <Badge variant="outline">Administrador</Badge> : null}
                    {!m.ativo ? <Badge variant="destructive">Desativado</Badge> : m.aguardando_ativacao ? (
                      <button type="button" className="equipe-convite-pendente" title="Reabrir convite de acesso" disabled={gerarM.isPending} onClick={() => { setNumero(""); gerarM.mutate({ id: m.id }); }}>
                        <StatusBadge variant="warning"><Clock aria-hidden="true" />Aguardando ativação</StatusBadge>
                      </button>
                    ) : m.tem_acesso ? <Badge>Com acesso ao painel</Badge> : <Badge variant="secondary">Sem login (sem e-mail)</Badge>}
                  </div>
                  {m.avaliacao_media !== null ? <p className="text-xs font-medium text-foreground">Avaliação média: {m.avaliacao_media.toLocaleString("pt-BR")}/10 ({m.avaliacao_total})</p> : null}
                  <p className="text-xs text-muted-foreground">
                    Vê: {m.permissoes.includes(PERM_ADMIN) ? "tudo (administrador)" : m.permissoes.length ? PAGINAS_EQUIPE.filter((x) => m.permissoes.includes(x.id)).map((x) => x.nome).join(", ") : "apenas o início"}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={Boolean(form)} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar colaborador" : "Adicionar colaborador"}</DialogTitle>
            <DialogDescription>Ele usará o mesmo painel que você, vendo só o que estiver marcado.</DialogDescription>
          </DialogHeader>
          {form ? (
            <div className="grid gap-4 py-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="equipe-nome">Nome</Label><Input id="equipe-nome" value={form.nome} placeholder="Maria Souza" onChange={(e) => setForm({ ...form, nome: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="equipe-funcao">Função</Label><Input id="equipe-funcao" value={form.funcao} placeholder="Atendimento" onChange={(e) => setForm({ ...form, funcao: e.target.value })} /></div>
                <div className="space-y-1.5">
                  <Label htmlFor="equipe-telefone">WhatsApp</Label>
                  <Input id="equipe-telefone" required value={form.telefone} placeholder="+55 11 99999-9999" inputMode="tel" onChange={(e) => setForm({ ...form, telefone: mascaraTelefone(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="equipe-email">E-mail</Label>
                  <Input id="equipe-email" required type="email" value={form.email} disabled={form.temAcesso} placeholder="maria@empresa.com" onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <p className="-mt-2 text-xs text-muted-foreground">
                {form.temAcesso ? "Este colaborador já tem login no painel." : "O colaborador define a própria senha pelo convite de acesso. Informe o WhatsApp com código do país e DDD."}
              </p>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={form.permissoes.includes(PERM_ADMIN)}
                  onCheckedChange={(c) => setForm({ ...form, permissoes: c ? [...form.permissoes.filter((p) => p !== PERM_ADMIN), PERM_ADMIN] : form.permissoes.filter((p) => p !== PERM_ADMIN) })}
                />
                <span>
                  <span className="block font-medium">Administrador</span>
                  <span className="block text-xs text-muted-foreground">Acesso geral à conta, inclusive à Equipe. Não pode excluir nem remover o administrador principal.</span>
                </span>
              </label>
              {!form.permissoes.includes(PERM_ADMIN) ? (
              <div className="space-y-2">
                <Label>Seções que pode ver</Label>
                <div className="space-y-2">
                  {SECOES_EQUIPE.map((sec) => {
                    const aberta = form.secoes.includes(sec.id);
                    return (
                      <div key={sec.id} className="rounded-lg border border-border/60 p-3">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                          <Checkbox
                            checked={aberta}
                            onCheckedChange={(c) => setForm({
                              ...form,
                              secoes: c ? [...form.secoes, sec.id] : form.secoes.filter((x) => x !== sec.id),
                              permissoes: c ? form.permissoes : form.permissoes.filter((p) => !sec.paginas.some((pg) => pg.id === p)),
                            })}
                          />
                          {sec.nome}
                        </label>
                        {aberta ? (
                          <div className="mt-3 grid gap-2 pl-6 sm:grid-cols-2">
                            {sec.paginas.map((pg) => (
                              <label key={pg.id} className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                                <Checkbox
                                  checked={form.permissoes.includes(pg.id)}
                                  onCheckedChange={(c) => setForm({ ...form, permissoes: c ? [...form.permissoes, pg.id] : form.permissoes.filter((p) => p !== pg.id) })}
                                />
                                {pg.nome}
                              </label>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
              ) : null}
              <label className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3 text-sm">
                <span>
                  Nome no topo das mensagens
                  <span className="block text-xs text-muted-foreground">O cliente vê o nome e a função do colaborador no começo de cada mensagem enviada pelo painel.</span>
                </span>
                <Switch checked={form.assinarNome} onCheckedChange={(v) => setForm({ ...form, assinarNome: v })} />
              </label>
              {form.id ? (
                <label className="flex items-center justify-between rounded-lg border border-border/60 p-3 text-sm">
                  Acesso ativo
                  <Switch checked={form.ativo} onCheckedChange={(v) => setForm({ ...form, ativo: v })} />
                </label>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button disabled={!form || salvarM.isPending || form.nome.trim().length < 2 || form.funcao.trim().length < 2 || !contatoEquipeSchema.safeParse(form).success} onClick={() => form && salvarM.mutate(form)}>
              {salvarM.isPending ? <Loader2 className="animate-spin" /> : null}Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(acesso)} onOpenChange={(o) => { if (!o) fecharAcesso(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Convite de acesso</DialogTitle>
            <DialogDescription>Link pessoal para {acesso?.nome} definir a própria senha. Enquanto a senha não for criada, reabra este convite em "Aguardando ativação".</DialogDescription>
          </DialogHeader>
          <div className="equipe-convite-campos">
            <Label htmlFor="equipe-link">Link de acesso</Label>
            <div className="equipe-convite-link">
              <Input id="equipe-link" readOnly value={acesso?.link ?? ""} onFocus={(e) => e.target.select()} />
              <Button variant="outline" onClick={() => {
                if (!acesso) return;
                void navigator.clipboard.writeText(acesso.link).then(() => toast.success("Link copiado."), () => toast.error("Não foi possível copiar. Selecione o link e copie."));
              }}><Copy />Copiar link</Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <EnvioCard className="equipe-convite-card">
                <h3 className="equipe-convite-titulo"><MessageCircle aria-hidden="true" />WhatsApp</h3>
                <p className="equipe-convite-aviso">Enviar dados para finalizar registro pelo WhatsApp{acesso ? ` (${mascaraTelefone(acesso.telefone)})` : ""}.</p>
                <Label htmlFor="equipe-numero-envio">Número que envia</Label>
                <Select id="equipe-numero-envio" value={numeroEnvio} onChange={(e) => setNumero(e.target.value)}>
                  <option value="">Selecione seu número</option>
                  {(templates.data ?? []).map((n) => <option key={n.id} value={n.id}>{n.nome} — {n.status === "APPROVED" ? "Modelo aprovado" : n.status === "PENDING" ? "Aguardando aprovação" : n.status === "REJECTED" ? "Modelo recusado" : "Modelo indisponível"}</option>)}
                </Select>
                {templates.isLoading ? <p className="equipe-convite-aviso" role="status">Consultando aprovação do modelo…</p> : null}
                {templates.error ? <p className="equipe-convite-aviso" role="alert">{templates.error.message}</p> : null}
                {templates.data && templates.data.length === 0 ? <p className="equipe-convite-aviso">Conecte um número de WhatsApp para enviar por aqui.</p> : null}
                {numeroEnvio && !templates.isLoading && !convitePodeEnviar(statusModelo) ? <p className="equipe-convite-aviso">O envio é liberado quando a Meta aprovar o modelo de convite.</p> : null}
                <Button className="equipe-convite-acao" aria-label="Realizar envio pelo WhatsApp" disabled={!acesso || gerarM.isPending || !convitePodeEnviar(statusModelo)} onClick={() => acesso && gerarM.mutate({ id: acesso.id, enviar: true })}>
                  {gerarM.isPending ? <Loader2 className="animate-spin" /> : null}Realizar envio
                </Button>
              </EnvioCard>
              <EnvioCard className="equipe-convite-card">
                <h3 className="equipe-convite-titulo"><Mail aria-hidden="true" />E-mail</h3>
                <p className="equipe-convite-aviso">Enviar dados para finalizar registro pelo e-mail{acesso ? ` (${acesso.email})` : ""}.</p>
                <p className="equipe-convite-aviso">O colaborador recebe um e-mail da Omniasyn com o botão para criar a senha.</p>
                <Button className="equipe-convite-acao" aria-label="Realizar envio por e-mail" disabled={!acesso || gerarM.isPending} onClick={() => acesso && gerarM.mutate({ id: acesso.id, email: true })}>
                  {gerarM.isPending ? <Loader2 className="animate-spin" /> : null}Realizar envio
                </Button>
              </EnvioCard>
            </div>
          </div>
          <DialogFooter><Button variant="outline" onClick={fecharAcesso}>Fechar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
