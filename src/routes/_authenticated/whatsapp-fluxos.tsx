import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  addEdge,
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, ArrowLeft, Bold, Bot, Code, Italic, List, ListOrdered, Loader2, MessageSquareText, Play, Plus, Phone, Save, Settings, Star, Strikethrough, Trash2, Workflow } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";
import { FLUXO_INICIAL, type FluxoDefinicao, type FluxoNo, type FluxoOpcao } from "@/lib/whatsapp-fluxos";
import { excluirFluxoWhatsapp, listarFluxosWhatsapp, salvarFluxoWhatsapp } from "@/lib/whatsapp-fluxos.functions";

export const Route = createFileRoute("/_authenticated/whatsapp-fluxos")({
  head: () => ({
    meta: [
      { title: "Fluxos do WhatsApp — Omniasyn" },
      { name: "description", content: "Monte fluxos automáticos de atendimento no WhatsApp com mensagens, menus, IA e avaliação." },
      { property: "og:title", content: "Fluxos do WhatsApp — Omniasyn" },
      { property: "og:description", content: "Editor visual de fluxos de atendimento para WhatsApp." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FluxosPage,
});

type TipoNo = FluxoNo["type"];
type NoData = Record<string, unknown>;
type RFNode = Node<NoData>;

const novoId = () => Math.random().toString(36).slice(2, 10);

const TITULOS: Record<TipoNo, string> = {
  inicio: "Início — mensagem do cliente",
  mensagem: "Mensagem automática",
  menu: "Redirecionamento por menu",
  ia: "Redirecionamento por IA",
  avaliacao: "Avaliação (1 a 10)",
};

/* ------------------------- Formatação WhatsApp ------------------------- */

function formatarWhats(texto: string) {
  const esc = texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .replace(/```([\s\S]+?)```/g, '<code class="rounded bg-muted px-1">$1</code>')
    .replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)_([^_\n]+)_/g, "$1<em>$2</em>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>");
}

function Previa({ texto }: { texto: string }) {
  return (
    <div
      className="whitespace-pre-wrap rounded-lg bg-success/10 p-3 text-sm text-foreground"
      dangerouslySetInnerHTML={{ __html: formatarWhats(texto || "Sua mensagem aparecerá aqui.") }}
    />
  );
}

function EditorMensagem({ value, onChange, rows = 6 }: { value: string; onChange: (v: string) => void; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const envolver = (antes: string, depois = antes) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b) || "texto";
    const novo = value.slice(0, a) + antes + sel + depois + value.slice(b);
    onChange(novo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + antes.length, a + antes.length + sel.length);
    });
  };
  const prefixar = (numerada: boolean) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const ini = value.lastIndexOf("\n", a - 1) + 1;
    const trecho = value.slice(ini, b) || "item";
    const linhas = trecho.split("\n").map((l, i) => `${numerada ? `${i + 1}. ` : "- "}${l.replace(/^(- |\d+\. )/, "")}`);
    onChange(value.slice(0, ini) + linhas.join("\n") + value.slice(b));
    requestAnimationFrame(() => el.focus());
  };
  const botoes = [
    { icon: Bold, label: "Negrito / título", acao: () => envolver("*") },
    { icon: Italic, label: "Itálico", acao: () => envolver("_") },
    { icon: Strikethrough, label: "Tachado", acao: () => envolver("~") },
    { icon: Code, label: "Código", acao: () => envolver("```") },
    { icon: List, label: "Lista", acao: () => prefixar(false) },
    { icon: ListOrdered, label: "Lista numerada", acao: () => prefixar(true) },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1 rounded-md border border-border/60 p-1">
        {botoes.map((b) => (
          <Button key={b.label} type="button" size="icon" variant="ghost" className="h-7 w-7" title={b.label} aria-label={b.label} onClick={b.acao}>
            <b.icon className="h-3.5 w-3.5" />
          </Button>
        ))}
      </div>
      <Textarea ref={ref} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Escreva a mensagem..." />
      <p className="text-xs text-muted-foreground">Prévia no WhatsApp:</p>
      <Previa texto={value} />
    </div>
  );
}

/* ------------------------------- Blocos ------------------------------- */

function Caixa({ tipo, selected, children, icone: Icone }: { tipo: TipoNo; selected?: boolean; children?: React.ReactNode; icone: typeof Play }) {
  return (
    <div className={cn("w-64 rounded-xl border bg-card p-3 text-left shadow-sm", selected ? "border-primary ring-2 ring-primary/30" : "border-border")}>
      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-foreground">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-primary/10 text-primary"><Icone className="h-3.5 w-3.5" /></span>
        {TITULOS[tipo]}
      </div>
      <div className="text-xs text-muted-foreground">{children}</div>
    </div>
  );
}

function NoInicio({ selected }: NodeProps<RFNode>) {
  return (
    <>
      <Caixa tipo="inicio" selected={selected} icone={Play}>O cliente envia uma mensagem para o número.</Caixa>
      <Handle type="source" position={Position.Right} id="out" />
    </>
  );
}
function NoMensagem({ data, selected }: NodeProps<RFNode>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Caixa tipo="mensagem" selected={selected} icone={MessageSquareText}>
        <span className="line-clamp-3 whitespace-pre-wrap">{String(data.texto || "Clique para escrever a mensagem.")}</span>
      </Caixa>
      <Handle type="source" position={Position.Right} id="out" />
    </>
  );
}
function NoMenu({ data, selected }: NodeProps<RFNode>) {
  const opcoes = (data.opcoes as FluxoOpcao[]) ?? [];
  const membros = (data.__membros as { id: string; nome: string }[]) ?? [];
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Caixa tipo="menu" selected={selected} icone={ListOrdered}>
        <p className="mb-2 line-clamp-2">{String(data.pergunta || "Escolha uma opção:")}</p>
        <div className="space-y-1">
          {opcoes.map((o, i) => (
            <div key={o.id} className="relative rounded-md border border-border/60 px-2 py-1 pr-4 text-foreground">
              {i + 1} - {o.rotulo || "Opção"}
              <span className="block text-[10px] text-muted-foreground">
                {o.membroId ? `→ ${membros.find((m) => m.id === o.membroId)?.nome ?? "atendente"}` : "→ próximo bloco"}
              </span>
              {!o.membroId ? <Handle type="source" position={Position.Right} id={`op-${o.id}`} style={{ top: "50%", right: -14 }} /> : null}
            </div>
          ))}
        </div>
      </Caixa>
    </>
  );
}
function NoIa({ data, selected }: NodeProps<RFNode>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Caixa tipo="ia" selected={selected} icone={Bot}>
        <p className="line-clamp-2">{String(data.pergunta || "Pergunta ao cliente o que ele precisa.")}</p>
        <p className="mt-1 text-[10px]">A IA escolhe o atendente da Equipe. Saída: se não conseguir escolher.</p>
      </Caixa>
      <Handle type="source" position={Position.Right} id="out" />
    </>
  );
}
function NoAvaliacao({ data, selected }: NodeProps<RFNode>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Caixa tipo="avaliacao" selected={selected} icone={Star}>
        <p className="line-clamp-2">{String(data.mensagem || "Como você avalia o atendimento?")}</p>
        <p className="mt-1 text-[10px]">Também é enviada ao clicar em Encerrar atendimento.</p>
      </Caixa>
      <Handle type="source" position={Position.Right} id="out" />
    </>
  );
}

const nodeTypes = { inicio: NoInicio, mensagem: NoMensagem, menu: NoMenu, ia: NoIa, avaliacao: NoAvaliacao };

function dadosPadrao(tipo: TipoNo): NoData {
  if (tipo === "mensagem") return { texto: "" };
  if (tipo === "menu") return { pergunta: "Olá! Escolha uma opção:", opcoes: [{ id: novoId(), rotulo: "Suporte", membroId: null }, { id: novoId(), rotulo: "Vendas", membroId: null }] };
  if (tipo === "ia") return { pergunta: "Conte em poucas palavras o que você precisa, para eu te direcionar ao atendente certo." };
  if (tipo === "avaliacao") return { mensagem: "Como você avalia o atendimento que recebeu?" };
  return {};
}

/* ------------------------------- Página ------------------------------- */

function FluxosPage() {
  const listar = useServerFn(listarFluxosWhatsapp);
  const listarNumeros = useServerFn(listarNumerosWhatsapp);
  const fluxos = useQuery({ queryKey: ["whatsapp-fluxos"], queryFn: () => listar() });
  const numeros = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listarNumeros() });
  const [selecionado, setSelecionado] = useState<string | "novo" | null>(null);

  const lista = fluxos.data?.fluxos ?? [];
  const atual = lista.find((f) => f.id === selecionado) ?? null;

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Fluxos</h1>
            <p className="mt-1 text-sm text-muted-foreground">Monte o caminho do cliente: mensagens automáticas, menus, direcionamento por IA e avaliação.</p>
          </div>
          <Button onClick={() => setSelecionado("novo")} disabled={fluxos.data?.pendenteSql}><Plus />Novo fluxo</Button>
        </div>

        {fluxos.isLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Carregando...</div>
        ) : fluxos.error ? (
          <Card><CardContent className="p-8 text-center text-sm text-destructive">{(fluxos.error as Error).message}</CardContent></Card>
        ) : fluxos.data?.pendenteSql ? (
          <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Os fluxos ainda não foram ativados no banco de dados. Rode o arquivo de configuração dos fluxos no seu banco externo.</CardContent></Card>
        ) : lista.length === 0 ? (
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex flex-col items-center gap-3 p-12 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-lg bg-primary/10 text-primary"><Workflow /></div>
              <p className="font-semibold">Crie seu primeiro fluxo</p>
              <p className="max-w-md text-sm text-muted-foreground">O fluxo responde antes da IA. Quando ele direciona o cliente para alguém da Equipe, essa pessoa assume a conversa.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {lista.map((f) => (
              <button key={f.id} onClick={() => setSelecionado(f.id)} className="text-left">
                <Card className="border-border/60 bg-card/70 transition hover:border-primary/60">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary"><Workflow className="h-5 w-5" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{f.nome}</p>
                      <p className="text-xs text-muted-foreground">{f.ativo ? "Ativo" : "Inativo"} · {f.numeros.length} número(s)</p>
                    </div>
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", f.ativo ? "bg-success" : "bg-muted-foreground/40")} />
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>
        )}
        {selecionado ? (
          <ReactFlowProvider>
            <Editor
              key={selecionado}
              fluxo={atual}
              membros={fluxos.data?.membros ?? []}
              numeros={(numeros.data ?? []).map((n) => ({ id: n.phone_number_id, nome: n.display_phone_number ?? n.verified_name ?? n.phone_number_id, ia: !!n.whatsapp_ai_agent_id }))}
              onSalvo={(id) => setSelecionado(id)}
              onExcluido={() => setSelecionado(null)}
              onVoltar={() => setSelecionado(null)}
            />
          </ReactFlowProvider>
        ) : null}
      </div>
    </DashboardShell>
  );
}

function Editor({
  fluxo,
  membros,
  numeros,
  onSalvo,
  onExcluido,
  onVoltar,
}: {
  fluxo: { id: string; nome: string; ativo: boolean; numeros: string[]; definicao: FluxoDefinicao } | null;
  membros: { id: string; nome: string; funcao: string }[];
  numeros: { id: string; nome: string; ia: boolean }[];
  onSalvo: (id: string) => void;
  onExcluido: () => void;
  onVoltar: () => void;
}) {
  const qc = useQueryClient();
  const salvar = useServerFn(salvarFluxoWhatsapp);
  const excluir = useServerFn(excluirFluxoWhatsapp);
  const def = fluxo?.definicao?.nodes?.length ? fluxo.definicao : FLUXO_INICIAL;
  const [nome, setNome] = useState(fluxo?.nome ?? "Novo fluxo");
  const [ativo, setAtivo] = useState(fluxo?.ativo ?? false);
  const [nums, setNums] = useState<string[]>(fluxo?.numeros ?? []);
  const [nodes, setNodes, onNodesChange] = useNodesState<RFNode>(def.nodes.map((n) => ({ ...n, data: { ...n.data } })) as RFNode[]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(def.edges.map((e) => ({ ...e, sourceHandle: e.sourceHandle ?? undefined })));
  const [selId, setSelId] = useState<string | null>(null);
  const [confirmarIa, setConfirmarIa] = useState<string | null>(null);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);

  const nodesView = useMemo(() => nodes.map((n) => (n.type === "menu" ? { ...n, data: { ...n.data, __membros: membros } } : n)), [nodes, membros]);
  const sel = nodes.find((n) => n.id === selId) ?? null;

  const onConnect = useCallback(
    (c: Connection) =>
      setEdges((eds) => addEdge({ ...c, id: novoId() }, eds.filter((e) => !(e.source === c.source && (e.sourceHandle ?? null) === (c.sourceHandle ?? null))))),
    [setEdges],
  );

  const atualizar = (patch: NoData) => setNodes((ns) => ns.map((n) => (n.id === selId ? { ...n, data: { ...n.data, ...patch } } : n)));

  const adicionar = (tipo: TipoNo) => {
    const id = novoId();
    const maxX = Math.max(...nodes.map((n) => n.position.x), 0);
    setNodes((ns) => [...ns, { id, type: tipo, position: { x: maxX + 320, y: 120 + (ns.length % 3) * 60 }, data: dadosPadrao(tipo) }]);
    setSelId(id);
  };

  const salvarM = useMutation({
    mutationFn: () => {
      const definicao = {
        nodes: nodes.map((n) => {
          const { __membros, ...data } = n.data as NoData & { __membros?: unknown };
          void __membros;
          return { id: n.id, type: n.type, position: n.position, data };
        }),
        edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null })),
      };
      return salvar({ data: { id: fluxo?.id ?? null, nome, ativo, numeros: nums, definicao: definicao as never } });
    },
    onSuccess: (r) => {
      toast.success("Fluxo salvo.");
      qc.invalidateQueries({ queryKey: ["whatsapp-fluxos"] });
      onSalvo(r.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const excluirM = useMutation({
    mutationFn: () => excluir({ data: { id: fluxo!.id } }),
    onSuccess: () => {
      toast.success("Fluxo excluído.");
      qc.invalidateQueries({ queryKey: ["whatsapp-fluxos"] });
      onExcluido();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const alternarNumero = (id: string, comIa: boolean) => {
    if (nums.includes(id)) {
      const prox = nums.filter((x) => x !== id);
      setNums(prox);
      setAtivo(prox.length > 0);
      return;
    }
    if (comIa) return setConfirmarIa(id);
    setNums([...nums, id]);
    setAtivo(true);
  };

  const blocos: { tipo: TipoNo; icone: typeof Play; desc: string }[] = [
    { tipo: "mensagem", icone: MessageSquareText, desc: "Envia um texto formatado ao cliente." },
    { tipo: "menu", icone: ListOrdered, desc: "Opções numeradas que levam a pessoas ou blocos." },
    { tipo: "ia", icone: Bot, desc: "A IA escolhe o atendente pela resposta do cliente." },
    { tipo: "avaliacao", icone: Star, desc: "Pede uma nota de 1 a 10 ao final." },
  ];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex h-14 items-center justify-between gap-3 border-b border-border/60 bg-card/70 px-3">
        <div className="flex items-center gap-2">
          <Button disabled={salvarM.isPending} onClick={() => salvarM.mutate()}>{salvarM.isPending ? <Loader2 className="animate-spin" /> : <Save />}Salvar</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><Settings />Configurações</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="z-[60] w-56">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger><Phone className="mr-2 h-4 w-4" />Números ({nums.length})</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="z-[60] w-64">
                  {numeros.length === 0 ? <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhum número conectado</p> : null}
                  {numeros.map((n) => (
                    <DropdownMenuCheckboxItem
                      key={n.id}
                      checked={nums.includes(n.id)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={() => alternarNumero(n.id, n.ia)}
                    >
                      <span className="flex-1">{n.nome}</span>
                      {n.ia ? <Bot className="ml-2 h-3.5 w-3.5 text-muted-foreground" /> : null}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              {fluxo ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirmarExcluir(true)}>
                    <Trash2 className="mr-2 h-4 w-4" />Excluir fluxo
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className={cn("ml-1 rounded-full px-2 py-0.5 text-xs", ativo ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
            {ativo ? `Ativo em ${nums.length} número(s)` : "Sem números — inativo"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Input aria-label="Nome do fluxo" className="h-9 w-56" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Button variant="ghost" onClick={onVoltar}><ArrowLeft />Voltar</Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_280px]">
        <div className="min-h-[400px] bg-muted/20">
          <ReactFlow
            nodes={nodesView}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelId(n.id)}
            deleteKeyCode={["Backspace", "Delete"]}
            onNodesDelete={(ds) => ds.some((d) => d.type === "inicio") && toast.error("O bloco de início não pode ser removido.")}
            fitView
          >
            <Background gap={20} />
            <Controls />
          </ReactFlow>
        </div>
        <aside className="space-y-2 overflow-auto border-l border-border/60 bg-card/70 p-3">
          <p className="px-1 text-sm font-semibold">Adicionar bloco</p>
          {blocos.map((b) => (
            <button key={b.tipo} onClick={() => adicionar(b.tipo)} className="flex w-full items-start gap-3 rounded-lg border border-border/60 bg-background p-3 text-left transition hover:border-primary/60">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"><b.icone className="h-4 w-4" /></div>
              <div>
                <p className="text-sm font-medium">{TITULOS[b.tipo]}</p>
                <p className="text-xs text-muted-foreground">{b.desc}</p>
              </div>
            </button>
          ))}
          <p className="px-1 pt-2 text-xs text-muted-foreground">Ligue os blocos arrastando da bolinha da direita até o próximo. Clique em um bloco para editar.</p>
        </aside>
      </div>

      <Dialog open={!!sel} onOpenChange={(o) => !o && setSelId(null)}>
        <DialogContent className="z-[60] max-h-[90vh] overflow-auto sm:max-w-xl">
          {sel ? (
            <>
              <DialogHeader><DialogTitle>{TITULOS[sel.type as TipoNo]}</DialogTitle></DialogHeader>
              <div className="space-y-4">
                {sel.type === "inicio" ? <p className="text-sm text-muted-foreground">Ponto de partida: toda nova conversa (ou depois de encerrar o atendimento) começa aqui.</p> : null}
                {sel.type === "mensagem" ? <EditorMensagem value={String(sel.data.texto ?? "")} onChange={(texto) => atualizar({ texto })} /> : null}
                {sel.type === "menu" ? <EditorMenu data={sel.data} membros={membros} onChange={atualizar} /> : null}
                {sel.type === "ia" ? (
                  <div className="space-y-3">
                    <div className="flex gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-foreground">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
                      A IA pode cometer erros ao escolher o atendente. Ela compara o pedido do cliente com o nome e a função de cada pessoa da Equipe.
                    </div>
                    {membros.length === 0 ? <p className="text-xs text-destructive">Cadastre pessoas na Equipe para a IA ter para quem direcionar.</p> : null}
                    <Label>Pergunta enviada ao cliente</Label>
                    <EditorMensagem rows={3} value={String(sel.data.pergunta ?? "")} onChange={(pergunta) => atualizar({ pergunta })} />
                  </div>
                ) : null}
                {sel.type === "avaliacao" ? (
                  <div className="space-y-2">
                    <Label>Mensagem da avaliação</Label>
                    <EditorMensagem rows={3} value={String(sel.data.mensagem ?? "")} onChange={(mensagem) => atualizar({ mensagem })} />
                    <p className="text-xs text-muted-foreground">O cliente responde com uma nota de 1 a 10, que fica ligada ao atendente e aparece na página Equipe.</p>
                  </div>
                ) : null}
              </div>
              <DialogFooter className="gap-2">
                {sel.type !== "inicio" ? (
                  <Button variant="outline" className="text-destructive" onClick={() => { setNodes((ns) => ns.filter((n) => n.id !== sel.id)); setEdges((es) => es.filter((e) => e.source !== sel.id && e.target !== sel.id)); setSelId(null); }}><Trash2 />Remover bloco</Button>
                ) : null}
                <Button onClick={() => setSelId(null)}>Concluir</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmarIa} onOpenChange={(o) => !o && setConfirmarIa(null)}>
        <AlertDialogContent className="z-[60]">
          <AlertDialogHeader>
            <AlertDialogTitle>Este número tem atendimento por IA</AlertDialogTitle>
            <AlertDialogDescription>A IA deste número será substituída por este fluxo. O fluxo passa a responder primeiro as novas conversas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirmarIa) { setNums([...nums, confirmarIa]); setAtivo(true); } setConfirmarIa(null); }}>Usar o fluxo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmarExcluir} onOpenChange={setConfirmarExcluir}>
        <AlertDialogContent className="z-[60]">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este fluxo?</AlertDialogTitle>
            <AlertDialogDescription>Essa ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => excluirM.mutate()}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditorMenu({ data, membros, onChange }: { data: NoData; membros: { id: string; nome: string; funcao: string }[]; onChange: (p: NoData) => void }) {
  const opcoes = (data.opcoes as FluxoOpcao[]) ?? [];
  const set = (o: FluxoOpcao[]) => onChange({ opcoes: o });
  return (
    <div className="space-y-3">
      <Label>Mensagem antes das opções</Label>
      <EditorMensagem rows={3} value={String(data.pergunta ?? "")} onChange={(pergunta) => onChange({ pergunta })} />
      <Label>Opções</Label>
      {opcoes.map((o, i) => (
        <div key={o.id} className="space-y-2 rounded-lg border border-border/60 p-2">
          <div className="flex items-center gap-2">
            <span className="w-6 text-sm font-semibold">{i + 1}</span>
            <Input value={o.rotulo} placeholder="Suporte" onChange={(e) => set(opcoes.map((x) => (x.id === o.id ? { ...x, rotulo: e.target.value } : x)))} />
            <Button size="icon" variant="ghost" aria-label="Remover opção" onClick={() => set(opcoes.filter((x) => x.id !== o.id))}><Trash2 /></Button>
          </div>
          <Select value={o.membroId ?? "proximo"} onValueChange={(v) => set(opcoes.map((x) => (x.id === o.id ? { ...x, membroId: v === "proximo" ? null : v } : x)))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="proximo">Seguir para o próximo bloco</SelectItem>
              {membros.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome} — {m.funcao}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => set([...opcoes, { id: novoId(), rotulo: "", membroId: null }])}><Plus />Adicionar opção</Button>
      <p className="text-xs text-muted-foreground">Se o cliente responder algo que não está no menu, ele recebe as opções de novo.</p>
    </div>
  );
}
