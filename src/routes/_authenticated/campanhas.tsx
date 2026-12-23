import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Papa from "papaparse";
import {
  Megaphone,
  Plus,
  Loader2,
  UploadCloud,
  FileText,
  X,
  Users,
  Activity,
  PhoneCall,
  CheckCircle2,
  XCircle,
  Clock,
} from "lucide-react";
import { toast } from "sonner";


import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  criarCampanha,
  listarCampanhas,
  listarLeadsCampanha,
  listarLinhasSip,
  type CampanhaBackend,
  type LinhaSip,
} from "@/lib/ligacao.functions";
import { camposDesconhecidos, lerLeads, normalizarTelefone, type LeadCsv } from "@/lib/campanha-csv";
import { listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";
import { PromptCampos } from "@/components/ligacao/prompt-campos";
import { Textarea } from "@/components/ui/textarea";


export const Route = createFileRoute("/_authenticated/campanhas")({
  head: () => ({
    meta: [
      { title: "Campanhas — Omniasyn" },
      {
        name: "description",
        content: "Crie e acompanhe campanhas de discagem automática.",
      },
      { property: "og:title", content: "Campanhas — Omniasyn" },
      {
        property: "og:description",
        content: "Crie e acompanhe campanhas de discagem automática.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CampanhasPage,
});

type ContatoCampanha = LeadCsv;

const STATUS_META: Record<
  string,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  rascunho: { label: "Rascunho", variant: "outline" },
  ativa: { label: "Ativa", variant: "default" },
  pausada: { label: "Pausada", variant: "secondary" },
  concluida: { label: "Concluída", variant: "secondary" },
};

function metaStatus(status: string) {
  return (
    STATUS_META[status] ?? {
      label: status.charAt(0).toUpperCase() + status.slice(1),
      variant: "outline" as const,
    }
  );
}

type ListaCsv = { campos: string[]; contatos: ContatoCampanha[]; ignorados: number };

function parseCsvContatos(file: File): Promise<ListaCsv> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const r = lerLeads(results.meta.fields ?? [], results.data);
        if (!r.colunaTelefone) {
          reject(new Error("Não encontrei a coluna de telefone. Use um título como telefone, celular ou whatsapp."));
          return;
        }
        if (r.leads.length === 0) {
          reject(new Error("Nenhum telefone válido encontrado na lista."));
          return;
        }
        resolve({ campos: r.campos, contatos: r.leads, ignorados: r.ignorados });
      },
      error: (err) => reject(new Error(`Falha ao ler o CSV: ${err.message}`)),
    });
  });
}

function CampanhasPage() {
  const [dialogAberto, setDialogAberto] = useState(false);
  const [campanhaAberta, setCampanhaAberta] = useState<CampanhaBackend | null>(
    null,
  );
  const queryClient = useQueryClient();


  // Formulário
  const [nome, setNome] = useState("");
  const [linhaId, setLinhaId] = useState("");
  const [simultaneas, setSimultaneas] = useState("2");
  const [numeroTransferencia, setNumeroTransferencia] = useState("");
  const [contatos, setContatos] = useState<ContatoCampanha[]>([]);
  const [campos, setCampos] = useState<string[]>([]);
  const [promptLigacao, setPromptLigacao] = useState("");
  const [funcionamento, setFuncionamento] = useState("");
  const [assistenteId, setAssistenteId] = useState("");
  const [arquivoNome, setArquivoNome] = useState<string | null>(null);
  const [lendoCsv, setLendoCsv] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  const linhasQuery = useQuery({
    queryKey: ["linhas-sip"],
    queryFn: async () => {
      const r = await listarLinhasSip();
      return r.ok ? r.linhas : ([] as LinhaSip[]);
    },
    retry: false,
  });
  const linhas = linhasQuery.data ?? [];

  const assistentesQuery = useQuery({
    queryKey: ["whatsapp-ai-agents"],
    queryFn: () => listWhatsappAiAgents(),
    enabled: dialogAberto,
  });
  const assistentes = (assistentesQuery.data ?? []) as { id: string; name: string }[];

  const campanhasQuery = useQuery({
    queryKey: ["campanhas"],
    queryFn: async () => {
      const r = await listarCampanhas();
      if (!r.ok) throw new Error(r.erro);
      return r.campanhas;
    },
    retry: false,
    refetchInterval: 15_000,
  });
  const campanhas = campanhasQuery.data ?? [];

  const resetarFormulario = () => {
    setNome("");
    setLinhaId("");
    setSimultaneas("2");
    setNumeroTransferencia("");
    setContatos([]);
    setCampos([]);
    setPromptLigacao("");
    setFuncionamento("");
    setAssistenteId("");
    setArquivoNome(null);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
  };

  const processarArquivo = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Envie apenas arquivos .csv");
      return;
    }
    setLendoCsv(true);
    try {
      const lista = await parseCsvContatos(file);
      setContatos(lista.contatos);
      setCampos(lista.campos);
      setArquivoNome(file.name);
      toast.success(
        `${lista.contatos.length} contato(s) válido(s) importados.` +
          (lista.ignorados ? ` ${lista.ignorados} linha(s) sem telefone válido ou repetidas foram ignoradas.` : ""),
      );
    } catch (e) {
      toast.error((e as Error).message);
      setContatos([]);
      setCampos([]);
      setArquivoNome(null);
    } finally {
      setLendoCsv(false);
    }
  }, []);

  const aoSoltarArquivo = (e: React.DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processarArquivo(file);
  };

  const removerArquivo = () => {
    setContatos([]);
    setCampos([]);
    setArquivoNome(null);
    if (inputArquivoRef.current) inputArquivoRef.current.value = "";
  };

  const podeCriar =
    nome.trim().length > 0 &&
    linhaId.length > 0 &&
    Number(simultaneas) >= 1 &&
    contatos.length > 0 &&
    camposDesconhecidos(promptLigacao, campos).length === 0;

  const criarMutation = useMutation({
    mutationFn: () =>
      criarCampanha({
        data: {
          nome: nome.trim(),
          id_configuracao_sip: linhaId,
          simultaneas: Math.max(1, Math.floor(Number(simultaneas))),
          numero_transferencia: numeroTransferencia.trim(),
          leads: contatos,
          ...(assistenteId ? { id_assistente: assistenteId } : {}),
          ...(promptLigacao.trim() ? { prompt_ligacao: promptLigacao.trim() } : {}),
          ...(funcionamento.trim() ? { prompt_funcionamento: funcionamento.trim() } : {}),
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(r.mensagem, {
        description: `${contatos.length} contatos enviados para discagem.`,
      });
      resetarFormulario();
      setDialogAberto(false);
      queryClient.invalidateQueries({ queryKey: ["campanhas"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <DashboardShell>
      <div className="flex w-full min-w-0 flex-col gap-6">
        <LigacoesNav />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Campanhas
            </h1>
            <p className="text-sm text-muted-foreground">
              Discador automático: crie campanhas a partir de uma lista CSV.
            </p>
          </div>

          <Dialog
            open={dialogAberto}
            onOpenChange={(open) => {
              setDialogAberto(open);
              if (!open) resetarFormulario();
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Nova campanha
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Nova campanha</DialogTitle>
                <DialogDescription>
                  Defina o nome, a linha de origem e envie o CSV de contatos.
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col gap-4 py-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="nome-campanha">Nome da campanha</Label>
                  <Input
                    id="nome-campanha"
                    placeholder="Ex: Recuperação de carrinho — Setembro"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    maxLength={100}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label>Tronco SIP de origem</Label>
                    <Select value={linhaId} onValueChange={setLinhaId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Escolha a linha" />
                      </SelectTrigger>
                      <SelectContent>
                        {linhasQuery.isLoading ? (
                          <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Carregando…
                          </div>
                        ) : linhas.length === 0 ? (
                          <div className="px-3 py-2 text-sm text-muted-foreground">
                            Nenhuma linha cadastrada. Crie uma na página
                            Ligação.
                          </div>
                        ) : (
                          linhas.map((l) => (
                            <SelectItem key={l.id} value={l.id}>
                              {l.nome_identificacao} ({l.telefone_associado})
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="simultaneas">Ligações simultâneas</Label>
                    <Input
                      id="simultaneas"
                      type="number"
                      min={1}
                      max={50}
                      value={simultaneas}
                      onChange={(e) => setSimultaneas(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="numero-transferencia">
                    Número para transferência{" "}
                    <span className="font-normal text-muted-foreground">
                      (opcional)
                    </span>
                  </Label>
                  <Input
                    id="numero-transferencia"
                    placeholder="Ex: +5511999999999"
                    value={numeroTransferencia}
                    onChange={(e) =>
                      setNumeroTransferencia(
                        normalizarTelefone(e.target.value),
                      )
                    }
                    maxLength={16}
                  />
                  <p className="text-xs text-muted-foreground">
                    Se preenchido, a IA poderá transferir a ligação para este
                    número durante o atendimento.
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>Lista de contatos (.csv)</Label>
                  <input
                    ref={inputArquivoRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) processarArquivo(file);
                    }}
                  />

                  {arquivoNome ? (
                    <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {arquivoNome}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            <Users className="mr-1 inline h-3 w-3" />
                            {contatos.length} contato(s) válido(s)
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={removerArquivo}
                        aria-label="Remover arquivo"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => inputArquivoRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setArrastando(true);
                      }}
                      onDragLeave={() => setArrastando(false)}
                      onDrop={aoSoltarArquivo}
                      className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
                        arrastando
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/50 hover:bg-muted/40"
                      }`}
                    >
                      {lendoCsv ? (
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                      ) : (
                        <UploadCloud className="h-6 w-6 text-muted-foreground" />
                      )}
                      <p className="text-sm text-muted-foreground">
                        {lendoCsv
                          ? "Lendo arquivo…"
                          : "Arraste o CSV aqui ou clique para selecionar"}
                      </p>
                      <p className="text-xs text-muted-foreground/70">
                        Precisa de uma coluna de telefone. As outras colunas viram campos do prompt.
                      </p>
                    </button>
                  )}
                </div>

                {campos.length > 0 ? (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="assistente-campanha">
                        Assistente virtual <span className="font-normal text-muted-foreground">(opcional)</span>
                      </Label>
                      <Select value={assistenteId} onValueChange={setAssistenteId} disabled={assistentes.length === 0}>
                        <SelectTrigger id="assistente-campanha">
                          <SelectValue placeholder={assistentes.length === 0 ? "Nenhum assistente criado" : "Escolha quem conduz as ligações"} />
                        </SelectTrigger>
                        <SelectContent>
                          {assistentes.map((a) => (
                            <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <PromptCampos id="prompt-ligacao" campos={campos} valor={promptLigacao} onChange={setPromptLigacao} maxLength={8000} />

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="prompt-funcionamento">
                        Prompt de funcionamento <span className="font-normal text-muted-foreground">(opcional)</span>
                      </Label>
                      <Textarea
                        id="prompt-funcionamento"
                        rows={3}
                        maxLength={4000}
                        value={funcionamento}
                        onChange={(e) => setFuncionamento(e.target.value)}
                        placeholder="Como a ligação deve funcionar: contexto da campanha, o que confirmar, quando transferir ou encerrar."
                      />
                      <p className="text-xs text-muted-foreground">
                        Regras e contexto da campanha. A personalidade e o conhecimento continuam vindo do assistente escolhido.
                      </p>
                    </div>
                  </>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDialogAberto(false)}
                >
                  Cancelar
                </Button>
                <Button
                  onClick={() => criarMutation.mutate()}
                  disabled={!podeCriar || criarMutation.isPending}
                >
                  {criarMutation.isPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Iniciar campanha
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5" />
              Suas campanhas
            </CardTitle>
            <CardDescription>
              Acompanhe o status e o progresso de cada discagem.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {campanhasQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando campanhas…
              </div>
            ) : campanhasQuery.isError ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <p className="text-sm font-medium">
                  Não foi possível carregar as campanhas
                </p>
                <p className="text-sm text-muted-foreground">
                  {(campanhasQuery.error as Error).message}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => campanhasQuery.refetch()}
                >
                  Tentar novamente
                </Button>
              </div>
            ) : campanhas.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <Megaphone className="h-8 w-8 text-muted-foreground/50" />
                <p className="text-sm font-medium">
                  Nenhuma campanha criada ainda
                </p>
                <p className="text-sm text-muted-foreground">
                  Clique em "Nova campanha" e importe seu primeiro CSV.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-center">Simultâneas</TableHead>
                      <TableHead>Criada em</TableHead>
                      <TableHead>Progresso</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {campanhas.map((c) => {
                      const meta = metaStatus(c.status);
                      return (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">
                            {c.nome}
                            <span className="block text-xs font-normal text-muted-foreground">
                              {c.total_leads} contato(s)
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                          </TableCell>
                          <TableCell className="text-center">
                            {c.simultaneas}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                            {formatarData(c.criado_em)}
                          </TableCell>
                          <TableCell className="min-w-[140px]">
                            <div className="flex items-center gap-2">
                              <Progress value={c.progresso} className="h-2" />
                              <span className="w-9 text-right text-xs text-muted-foreground">
                                {c.progresso}%
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setCampanhaAberta(c)}
                            >
                              <Activity className="mr-2 h-3.5 w-3.5" />
                              Ver progresso
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <MonitorCampanhaDialog
        campanha={campanhaAberta}
        onOpenChange={(open) => {
          if (!open) setCampanhaAberta(null);
        }}
      />
    </DashboardShell>
  );
}

function formatarData(valor: string | null) {
  if (!valor) return "—";
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const LEAD_STATUS_META: Record<
  string,
  { label: string; classe: string; Icone: typeof Clock }
> = {
  pendente: {
    label: "Pendente",
    classe: "bg-muted text-muted-foreground border-border",
    Icone: Clock,
  },
  enfileirado: {
    label: "Enfileirado",
    classe: "bg-muted text-muted-foreground border-border",
    Icone: Clock,
  },
  chamando: {
    label: "Chamando",
    classe:
      "animate-pulse border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400",
    Icone: PhoneCall,
  },
  atendido: {
    label: "Atendido",
    classe:
      "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    Icone: CheckCircle2,
  },
  falhou: {
    label: "Falhou",
    classe:
      "border-destructive/40 bg-destructive/15 text-destructive",
    Icone: XCircle,
  },
};

function metaLead(status: string) {
  return (
    LEAD_STATUS_META[status] ?? {
      label: status.charAt(0).toUpperCase() + status.slice(1),
      classe: "bg-muted text-muted-foreground border-border",
      Icone: Clock,
    }
  );
}

function MonitorCampanhaDialog({
  campanha,
  onOpenChange,
}: {
  campanha: CampanhaBackend | null;
  onOpenChange: (open: boolean) => void;
}) {
  const leadsQuery = useQuery({
    queryKey: ["campanha-leads", campanha?.id],
    enabled: !!campanha,
    queryFn: async () => {
      const r = await listarLeadsCampanha({ data: { id: campanha!.id } });
      if (!r.ok) throw new Error(r.erro);
      return r.leads;
    },
    retry: false,
    refetchInterval: 3000,
  });

  const leads = leadsQuery.data ?? [];
  const resumo = leads.reduce<Record<string, number>>((acc, l) => {
    acc[l.status] = (acc[l.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <Dialog open={!!campanha} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            {campanha?.nome ?? "Campanha"}
          </DialogTitle>
          <DialogDescription>
            Monitoramento ao vivo — a lista atualiza automaticamente a cada 3
            segundos.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          {["chamando", "atendido", "falhou", "pendente"].map((s) => {
            const m = metaLead(s);
            return (
              <span
                key={s}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium ${m.classe}`}
              >
                {m.label}: {resumo[s] ?? 0}
              </span>
            );
          })}
        </div>

        <div className="max-h-[50vh] overflow-y-auto rounded-lg border">
          {leadsQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando leads…
            </div>
          ) : leadsQuery.isError ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {(leadsQuery.error as Error).message}
            </div>
          ) : leads.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Nenhum lead nesta campanha.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Telefone</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((l) => {
                  const m = metaLead(l.status);
                  const Icone = m.Icone;
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="font-medium">{l.nome}</TableCell>
                      <TableCell className="font-mono text-sm text-muted-foreground">
                        {l.telefone}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${m.classe}`}
                        >
                          <Icone className="h-3 w-3" />
                          {m.label}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

