import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { deleteWhatsappAiAgent, getGeminiCredentialStatus, listWhatsappAiAgents, saveWhatsappAiAgent } from "@/lib/whatsapp-ai.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";


type Agent = Awaited<ReturnType<typeof listWhatsappAiAgents>>[number];
type FormState = {
  id: string | null;
  name: string;
  area: "suporte" | "vendas" | "educacao";
  mission: string;
  tone: "acolhedor" | "formal" | "descontraido" | "tecnico";
  emojiUsage: "nunca" | "raramente" | "frequente";
  responseLength: "curtas" | "medias" | "detalhadas";
  language: "pt-BR" | "en" | "es" | "fr" | "it" | "de";
  restrictions: string;
  knowledge: string;
  captureFields: string[];
  autoAtender: boolean;
  assinarNome: boolean;
  quandoRedirecionar: string;
};

const emptyForm: FormState = {
  id: null,
  name: "",
  area: "suporte",
  mission: "",
  tone: "acolhedor",
  emojiUsage: "raramente",
  responseLength: "medias",
  language: "pt-BR",
  restrictions: "",
  knowledge: "",
  captureFields: [],
  autoAtender: true,
  assinarNome: false,
  quandoRedirecionar: "",
};

function agentToForm(agent: Agent): FormState {
  return {
    id: agent.id,
    name: agent.name,
    area: agent.area as FormState["area"],
    mission: agent.mission,
    tone: agent.tone as FormState["tone"],
    emojiUsage: agent.emoji_usage as FormState["emojiUsage"],
    responseLength: agent.response_length as FormState["responseLength"],
    language: ((agent as { language?: string }).language ?? "pt-BR") as FormState["language"],
    restrictions: agent.restrictions,
    knowledge: agent.knowledge,
    captureFields: Array.isArray((agent as { capture_fields?: unknown }).capture_fields)
      ? ((agent as { capture_fields: string[] }).capture_fields)
      : [],
    autoAtender: (agent as { auto_atender?: boolean | null }).auto_atender !== false,
    assinarNome: (agent as { assinar_nome?: boolean | null }).assinar_nome === true,
    quandoRedirecionar: (agent as { quando_redirecionar?: string | null }).quando_redirecionar ?? "",
  };
}

export function WhatsappAgentsSection() {
  const queryClient = useQueryClient();
  const listAgents = useServerFn(listWhatsappAiAgents);
  const listNumbers = useServerFn(listarNumerosWhatsapp);
  const saveAgent = useServerFn(saveWhatsappAiAgent);
  const removeAgent = useServerFn(deleteWhatsappAiAgent);
  const getCredentialStatus = useServerFn(getGeminiCredentialStatus);
  const [form, setForm] = useState<FormState | null>(null);

  const agents = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listAgents() });
  const geminiStatus = useQuery({ queryKey: ["gemini-credential-status"], queryFn: () => getCredentialStatus() });
  const numbers = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listNumbers() });
  const save = useMutation({
    mutationFn: (value: FormState) => saveAgent({ data: { ...value, mission: "", restrictions: "", captureFields: value.captureFields.map((c) => c.trim()).filter(Boolean) } }),
    onSuccess: () => {
      toast.success("Assistente salvo.");
      setForm(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-ai-agents"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeAgent({ data: { id } }),
    onSuccess: () => {
      toast.success("Assistente excluído.");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-ai-agents"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Atendentes do WhatsApp</h2>
            <p className="mt-1 text-sm text-muted-foreground">Crie a inteligência que atenderá seus clientes pelo WhatsApp.</p>
          </div>
          <Button onClick={() => setForm(emptyForm)}><Plus />Criar assistente</Button>
        </div>

        {agents.isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Carregando...</div>
        ) : (agents.data ?? []).length === 0 ? (
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex flex-col items-center gap-3 p-12 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-lg bg-primary/10 text-primary"><Bot /></div>
              <p className="font-semibold">Nenhum assistente criado</p>
              <p className="max-w-md text-sm text-muted-foreground">Crie seu primeiro assistente e depois vincule-o a um número de WhatsApp.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(agents.data ?? []).map((agent) => {
              const linked = (numbers.data ?? []).filter((number) => number.whatsapp_ai_agent_id === agent.id);
              return (
                <Card key={agent.id} className="border-border/60 bg-card/70">
                  <CardHeader className="flex flex-row items-start justify-between gap-3">
                    <div className="min-w-0"><CardTitle className="truncate text-base">{agent.name}</CardTitle><p className="mt-1 text-xs text-muted-foreground">Gemini · {agent.area}</p></div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label="Editar assistente" onClick={() => setForm(agentToForm(agent))}><Pencil /></Button>
                      <Button size="icon" variant="ghost" aria-label="Excluir assistente" disabled={remove.isPending} onClick={() => remove.mutate(agent.id)}><Trash2 /></Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(() => {
                      const campos = Array.isArray((agent as { capture_fields?: unknown }).capture_fields) ? ((agent as { capture_fields: string[] }).capture_fields).filter(Boolean) : [];
                      return campos.length ? (
                        <div><p className="text-xs font-medium text-foreground">Dados a capturar</p><p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{campos.join(" · ")}</p></div>
                      ) : <p className="text-sm text-muted-foreground">Nenhum dado a capturar.</p>;
                    })()}
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{agent.tone}</Badge>
                      <Badge variant="secondary">respostas {agent.response_length}</Badge>
                    </div>
                    <div className="border-t border-border/60 pt-3">
                      <p className="text-xs font-medium text-foreground">{linked.length} número(s) vinculado(s)</p>
                      {linked.map((number) => <p key={number.id} className="mt-1 truncate text-xs text-muted-foreground">{number.display_phone_number ?? number.verified_name}</p>)}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={Boolean(form)} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{form?.id ? "Editar assistente" : "Criar assistente"}</DialogTitle><DialogDescription>Defina como o assistente deve se apresentar, responder e agir.</DialogDescription></DialogHeader>
          {form ? <div className="grid gap-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome"><Input value={form.name} placeholder="Luna" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="IA utilizada">
                <Input value="Gemini" disabled />
                {geminiStatus.data && !geminiStatus.data.configured ? (
                  <p className="text-sm font-medium text-destructive">
                    A chave da API do Gemini não está configurada. Preencha em menu Outros → API antes de salvar o assistente.
                  </p>
                ) : null}
              </Field>
              <Field label="Área"><AgentSelect value={form.area} onValueChange={(area) => setForm({ ...form, area: area as FormState["area"] })} options={[['suporte','Suporte'],['vendas','Vendas'],['educacao','Educação']]} /></Field>
              <Field label="Tom"><AgentSelect value={form.tone} onValueChange={(tone) => setForm({ ...form, tone: tone as FormState["tone"] })} options={[['acolhedor','Acolhedor'],['formal','Formal'],['descontraido','Descontraído'],['tecnico','Técnico']]} /></Field>
              <Field label="Emojis"><AgentSelect value={form.emojiUsage} onValueChange={(emojiUsage) => setForm({ ...form, emojiUsage: emojiUsage as FormState["emojiUsage"] })} options={[['nunca','Nunca'],['raramente','Raramente'],['frequente','Com frequência']]} /></Field>
              <Field label="Tamanho das respostas"><AgentSelect value={form.responseLength} onValueChange={(responseLength) => setForm({ ...form, responseLength: responseLength as FormState["responseLength"] })} options={[['curtas','Curtas'],['medias','Médias'],['detalhadas','Detalhadas']]} /></Field>
              <Field label="Idioma"><AgentSelect value={form.language} onValueChange={(language) => setForm({ ...form, language: language as FormState["language"] })} options={[["pt-BR","Português (Brasil)"],["en","Inglês"],["es","Espanhol"],["fr","Francês"],["it","Italiano"],["de","Alemão"]]} /></Field>
            </div>
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="auto-atender">Atender automaticamente todos os contatos</Label>
                <p className="mt-1 text-xs text-muted-foreground">Ligado: toda conversa começa com a IA ativa. Desligado: a IA só responde quando você ativar o botão "IA" na conversa.</p>
              </div>
              <Switch id="auto-atender" checked={form.autoAtender} onCheckedChange={(autoAtender) => setForm({ ...form, autoAtender })} />
            </div>
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="assinar-nome">Assinatura de atendente no começo da mensagem</Label>
                <p className="mt-1 text-xs text-muted-foreground">Ligado: as respostas da IA começam com o nome do assistente em negrito. Desligado: a mensagem vai sem o nome.</p>
              </div>
              <Switch id="assinar-nome" checked={form.assinarNome} onCheckedChange={(assinarNome) => setForm({ ...form, assinarNome })} />
            </div>
            <Field label="Quando transferir para um atendente">
              <p className="text-xs text-muted-foreground">Descreva quando a IA deve parar e acionar o aviso de redirecionamento (ex.: quando o cliente informar valor do imóvel, renda e entrada para o financiamento).</p>
              <Textarea value={form.quandoRedirecionar} maxLength={3000} rows={3} placeholder="Ex.: Quando tiver todas as informações para a simulação de financiamento." onChange={(e) => setForm({ ...form, quandoRedirecionar: e.target.value })} />
            </Field>
            <Field label="Dados a capturar na conversa">
              <p className="text-xs text-muted-foreground">Cada campo é uma informação que a IA identifica nas mensagens e salva no perfil do contato (ex.: Nome completo, E-mail, CPF).</p>
              <div className="grid gap-2">
                {form.captureFields.map((campo, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input
                      value={campo}
                      maxLength={60}
                      placeholder="Ex.: E-mail"
                      onChange={(e) => {
                        const lista = [...form.captureFields];
                        lista[i] = e.target.value;
                        setForm({ ...form, captureFields: lista });
                      }}
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remover campo" onClick={() => setForm({ ...form, captureFields: form.captureFields.filter((_, j) => j !== i) })}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="w-fit" disabled={form.captureFields.length >= 20} onClick={() => setForm({ ...form, captureFields: [...form.captureFields, ""] })}>
                  <Plus />Adicionar campo
                </Button>
              </div>
            </Field>
            <Field label="Inteligência">
              <Textarea rows={8} value={form.knowledge} placeholder="Produtos, políticas, respostas frequentes e tudo que a IA precisa saber." onChange={(e) => setForm({ ...form, knowledge: e.target.value })} />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" asChild>
                  <label className="cursor-pointer">
                    <Upload />Importar instruções de arquivo
                    <input
                      type="file"
                      accept=".txt,.md,.docx,.doc,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        try {
                          const texto = await lerArquivoInstrucoes(file);
                          if (!texto.trim()) throw new Error("O arquivo não tem texto.");
                          setForm((atual) => atual ? { ...atual, knowledge: [atual.knowledge.trim(), texto.trim()].filter(Boolean).join("\n\n").slice(0, 60000) } : atual);
                          toast.success(`Instruções de "${file.name}" adicionadas à inteligência.`);
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
                        }
                      }}
                    />
                  </label>
                </Button>
                <span className="text-xs text-muted-foreground">.txt ou .docx (Word) · {form.knowledge.length.toLocaleString("pt-BR")}/60.000 caracteres</span>
              </div>
            </Field>
          </div> : null}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button disabled={!form || save.isPending || (geminiStatus.data ? !geminiStatus.data.configured : false)} onClick={() => form && save.mutate(form)}>{save.isPending ? <Loader2 className="animate-spin" /> : null}Salvar assistente</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

function AgentSelect({ value, onValueChange, options }: { value: string; onValueChange: (value: string) => void; options: [string, string][] }) {
  return <Select value={value} onValueChange={onValueChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{options.map(([itemValue, label]) => <SelectItem key={itemValue} value={itemValue}>{label}</SelectItem>)}</SelectContent></Select>;
}
async function lerArquivoInstrucoes(file: File): Promise<string> {
  const nome = file.name.toLowerCase();
  if (file.size > 10 * 1024 * 1024) throw new Error("Arquivo muito grande (máximo 10 MB).");
  if (nome.endsWith(".txt") || nome.endsWith(".md") || file.type === "text/plain") return file.text();
  if (nome.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value;
  }
  if (nome.endsWith(".doc")) {
    throw new Error("Arquivos .doc antigos não podem ser lidos. No Word, use Salvar como → .docx e envie de novo.");
  }
  throw new Error("Formato não suportado. Envie .txt ou .docx.");
}
