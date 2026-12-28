import { normalizarTemperatura, promptUnificado, TEMPERATURA_PADRAO } from "@/lib/assistente-config";
import { normalizarVoz, VOZ_DO_AGENTE } from "@/lib/ligacao-ia";
import { normalizarReuniao, REUNIAO_PADRAO } from "@/lib/agenda-ia";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteWhatsappAiAgent, getGeminiCredentialStatus, listWhatsappAiAgents, saveWhatsappAiAgent } from "@/lib/whatsapp-ai.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";
import { getEmailDestino } from "@/lib/emails-notificacoes.functions";
import { emailValido, normalizarNumero } from "@/lib/notificacoes-atendimento";

function validarNumeros(lista: string[]) {
  return lista.filter((v) => v.trim()).map((v) => {
    const n = normalizarNumero(v);
    if (!n) throw new Error(`Número de WhatsApp inválido: ${v}`);
    return n;
  });
}
function validarEmails(lista: string[]) {
  return lista.map((v) => v.trim()).filter(Boolean).map((v) => {
    if (!emailValido(v)) throw new Error(`E-mail inválido: ${v}`);
    return v;
  });
}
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
  retornoAusencia: false,
  retornoHoras: [],
  notificarWhatsapp: false,
  notificarWhatsappNumeros: [],
  notificarEmail: false,
  notificarEmails: [],
  reunioes: REUNIAO_PADRAO,
  temperatura: TEMPERATURA_PADRAO,
  mensagemFinalizacao: "",
  voz: VOZ_DO_AGENTE,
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
    knowledge: promptUnificado({ knowledge: agent.knowledge, quando_redirecionar: (agent as { quando_redirecionar?: string }).quando_redirecionar ?? null, assuntos: (agent as { assuntos?: unknown }).assuntos }),
    captureFields: Array.isArray((agent as { capture_fields?: unknown }).capture_fields)
      ? ((agent as { capture_fields: string[] }).capture_fields)
      : [],
    autoAtender: (agent as { auto_atender?: boolean | null }).auto_atender !== false,
    assinarNome: (agent as { assinar_nome?: boolean | null }).assinar_nome === true,
    quandoRedirecionar: "",
    retornoAusencia: (agent as { retorno_ausencia?: boolean | null }).retorno_ausencia === true,
    retornoHoras: Array.isArray((agent as { retorno_horas?: unknown }).retorno_horas) ? ((agent as unknown as { retorno_horas: number[] }).retorno_horas).map(String) : [],
    notificarWhatsapp: (agent as { notificar_whatsapp?: boolean | null }).notificar_whatsapp === true,
    notificarWhatsappNumeros: (agent as { notificar_whatsapp_numeros?: string[] | null }).notificar_whatsapp_numeros ?? [],
    notificarEmail: (agent as { notificar_email?: boolean | null }).notificar_email === true,
    notificarEmails: (agent as { notificar_emails?: string[] | null }).notificar_emails ?? [],
    reunioes: normalizarReuniao((agent as { reunioes?: unknown }).reunioes),
    temperatura: normalizarTemperatura((agent as { temperatura?: unknown }).temperatura),
    mensagemFinalizacao: (agent as { mensagem_finalizacao?: string | null }).mensagem_finalizacao ?? "",
    voz: normalizarVoz((agent as { voz?: unknown }).voz),
  };
}

function useSalvarAssistente(aoSalvar: () => void) {
  const queryClient = useQueryClient();
  const saveAgent = useServerFn(saveWhatsappAiAgent);
  return useMutation({
    mutationFn: (value: FormState) => saveAgent({ data: { ...value, mission: "", restrictions: "", captureFields: value.captureFields.map((c) => c.trim()).filter(Boolean), retornoHoras: value.retornoHoras.map(Number).filter((h) => h >= 1 && h <= 23), notificarWhatsappNumeros: validarNumeros(value.notificarWhatsappNumeros), notificarEmails: validarEmails(value.notificarEmails), assuntos: [], quandoRedirecionar: "" } }),
    // Guarda na tela o que foi salvo e só fecha depois de recarregar a lista:
    // reabrir antes mostrava os valores antigos.
    onSuccess: async (_resultado, value) => {
      if (value.id) {
        const salvo = {
          name: value.name,
          area: value.area,
          tone: value.tone,
          emoji_usage: value.emojiUsage,
          response_length: value.responseLength,
          language: value.language,
          knowledge: value.knowledge,
          capture_fields: value.captureFields.map((c) => c.trim()).filter(Boolean),
          auto_atender: value.autoAtender,
          assinar_nome: value.assinarNome,
          quando_redirecionar: value.quandoRedirecionar,
          retorno_ausencia: value.retornoAusencia,
          retorno_horas: value.retornoHoras.map(Number).filter((h) => h >= 1 && h <= 23),
          notificar_whatsapp: value.notificarWhatsapp,
          notificar_whatsapp_numeros: value.notificarWhatsappNumeros,
          notificar_email: value.notificarEmail,
          notificar_emails: value.notificarEmails,
          reunioes: value.reunioes,
          assuntos: [],
          temperatura: value.temperatura,
          mensagem_finalizacao: value.mensagemFinalizacao.trim(),
          voz: value.voz,
        };
        queryClient.setQueryData<Agent[]>(["whatsapp-ai-agents"], (lista) =>
          lista?.map((agente) => (agente.id === value.id ? ({ ...agente, ...salvo } as Agent) : agente)),
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["whatsapp-ai-agents"] });
      toast.success("Assistente salvo.");
      aoSalvar();
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/** Pop-up de criação de assistente, o mesmo da página Assistentes Virtuais. */
export function CriarAssistenteDialog({ aoFechar }: { aoFechar: () => void }) {
  const listAgents = useServerFn(listWhatsappAiAgents);
  const getCredentialStatus = useServerFn(getGeminiCredentialStatus);
  const getDestino = useServerFn(getEmailDestino);
  const [form, setForm] = useState<FormState | null>(emptyForm);
  const destino = useQuery({ queryKey: ["email-destino"], queryFn: () => getDestino() });
  const agents = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listAgents() });
  const geminiStatus = useQuery({ queryKey: ["gemini-credential-status"], queryFn: () => getCredentialStatus() });
  const save = useSalvarAssistente(aoFechar);
  useEffect(() => { if (form === null) aoFechar(); }, [form, aoFechar]);
  return (
    <AgentWizardDialog
      emailConta={destino.data?.email}
      form={form}
      setForm={setForm}
      areasExistentes={(agents.data ?? []).map((a) => AREA_LEGADA[a.area] ?? a.area)}
      geminiConfigurado={geminiStatus.data ? geminiStatus.data.configured : true}
      salvando={save.isPending}
      onSalvar={(f) => save.mutate(f)}
    />
  );
}

export function WhatsappAgentsSection() {
  const queryClient = useQueryClient();
  const listAgents = useServerFn(listWhatsappAiAgents);
  const listNumbers = useServerFn(listarNumerosWhatsapp);
  const removeAgent = useServerFn(deleteWhatsappAiAgent);
  const getCredentialStatus = useServerFn(getGeminiCredentialStatus);
  const [form, setForm] = useState<FormState | null>(null);
  const getDestino = useServerFn(getEmailDestino);
  const destino = useQuery({ queryKey: ["email-destino"], queryFn: () => getDestino() });

  const agents = useQuery({ queryKey: ["whatsapp-ai-agents"], queryFn: () => listAgents() });
  const geminiStatus = useQuery({ queryKey: ["gemini-credential-status"], queryFn: () => getCredentialStatus() });
  const numbers = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listNumbers() });
  const save = useSalvarAssistente(() => setForm(null));
  const remove = useMutation({
    mutationFn: (id: string) => removeAgent({ data: { id } }),
    onSuccess: () => {
      toast.success("Assistente excluído.");
      setForm(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-ai-agents"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <>
      <div className="space-y-6">
        {agents.isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="mr-2 animate-spin" />Carregando...</div>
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
                  onClick={() => setForm(agentToForm(agent))}
                  onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) e.currentTarget.click(); }}
                >
                  <CardHeader className="flex flex-row items-start justify-between gap-3">
                    <div className="min-w-0"><CardTitle className="truncate text-base">{agent.name}</CardTitle><p className="mt-1 text-xs text-muted-foreground">Gemini · {AREA_LEGADA[agent.area] ?? agent.area}</p></div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(() => {
                      const campos = Array.isArray((agent as { capture_fields?: unknown }).capture_fields) ? ((agent as { capture_fields: string[] }).capture_fields).filter(Boolean) : [];
                      return campos.length ? (
                        <div><p className="text-xs font-medium text-foreground">Dados a capturar</p><p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{campos.join(" · ")}</p></div>
                      ) : <p className="text-sm text-muted-foreground">Nenhum dado a capturar.</p>;
                    })()}
                    <div className="border-t border-border/60 pt-3">
                      <p className="text-xs font-medium text-foreground">{linked.length} número(s) vinculado(s)</p>
                      {linked.map((number) => <p key={number.id} className="mt-1 truncate text-xs text-muted-foreground">{number.display_phone_number ?? number.verified_name}</p>)}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            <button
              type="button"
              onClick={() => setForm(emptyForm)}
              className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border/60 text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              <span className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><Plus /></span>
              <span className="text-sm font-medium">Criar assistente</span>
            </button>
          </div>
        )}
      </div>

      <AgentWizardDialog
        emailConta={destino.data?.email}
        form={form}
        setForm={setForm}
        areasExistentes={(agents.data ?? []).map((a) => AREA_LEGADA[a.area] ?? a.area)}
        geminiConfigurado={geminiStatus.data ? geminiStatus.data.configured : true}
        salvando={save.isPending}
        onSalvar={(f) => save.mutate(f)}
        onExcluir={(id) => remove.mutate(id)}
        excluindo={remove.isPending}
      />
    </>
  );
}
