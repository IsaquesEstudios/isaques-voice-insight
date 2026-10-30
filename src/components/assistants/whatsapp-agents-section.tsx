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
import { AgentCapturasDialog, type AgenteResumo } from "@/components/assistants/whatsapp-agent-capturas";
import { AgentWizardDialog, type FormState } from "@/components/assistants/whatsapp-agent-wizard";


type Agent = Awaited<ReturnType<typeof listWhatsappAiAgents>>[number];
const AREA_LEGADA: Record<string, string> = { suporte: "Suporte", vendas: "Vendas", educacao: "Educação" };

const emptyForm: FormState = {
  id: null,
  name: "",
  area: "",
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
    area: AREA_LEGADA[agent.area] ?? agent.area,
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
  const [aberto, setAberto] = useState<AgenteResumo | null>(null);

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
                <Card
                  key={agent.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Abrir ${agent.name}`}
                  className="cursor-pointer border-border/60 bg-card/70 transition-colors hover:border-primary/50"
                  onClick={() => setAberto({ id: agent.id, name: agent.name, area: AREA_LEGADA[agent.area] ?? agent.area, campos: Array.isArray((agent as { capture_fields?: unknown }).capture_fields) ? (agent as { capture_fields: string[] }).capture_fields.filter(Boolean) : [], numeros: linked.map((n) => n.display_phone_number ?? n.verified_name ?? ""), autoAtender: (agent as { auto_atender?: boolean | null }).auto_atender !== false, assinarNome: (agent as { assinar_nome?: boolean | null }).assinar_nome === true })}
                  onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) e.currentTarget.click(); }}
                >
                  <CardHeader className="flex flex-row items-start justify-between gap-3">
                    <div className="min-w-0"><CardTitle className="truncate text-base">{agent.name}</CardTitle><p className="mt-1 text-xs text-muted-foreground">Gemini · {AREA_LEGADA[agent.area] ?? agent.area}</p></div>
                    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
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

      <AgentWizardDialog
        form={form}
        setForm={setForm}
        areasExistentes={(agents.data ?? []).map((a) => AREA_LEGADA[a.area] ?? a.area)}
        geminiConfigurado={geminiStatus.data ? geminiStatus.data.configured : true}
        salvando={save.isPending}
        onSalvar={(f) => save.mutate(f)}
      />
      <AgentCapturasDialog
        agente={aberto}
        onClose={() => setAberto(null)}
        onEditar={() => { const ag = (agents.data ?? []).find((a) => a.id === aberto?.id); setAberto(null); if (ag) setForm(agentToForm(ag)); }}
      />
    </>
  );
}
