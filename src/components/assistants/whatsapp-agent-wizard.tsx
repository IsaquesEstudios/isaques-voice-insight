import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, Pencil, Plus, Sparkles, Split, Trash2, Upload, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ReuniaoConfig } from "@/lib/agenda-ia";
import { Textarea } from "@/components/ui/textarea";
import { Badge as CaptureBadge, Button as PromptButton, Card as PromptCard, Input as PromptInput, Switch as NotificationSwitch, Textarea as PromptTextarea } from "@/design-system/the-cozy-codex-533835";
import { camposCapturaParaSalvar } from "./captura-config";
import type { AssuntoIa } from "@/lib/assuntos-ia";
import { assistirPromptAgente, dividirPromptAgente } from "@/lib/whatsapp-ai.functions";
import { estimarCustoDivisao, formatarReais } from "@/lib/divisao-prompt";
import { statusModeloNotificacao } from "@/lib/whatsapp-modelo-notificacao.functions";

export type FormState = {
  id: string | null;
  name: string;
  area: string;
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
  retornoAusencia: boolean;
  retornoHoras: string[];
  notificarWhatsapp: boolean;
  notificarWhatsappNumeros: string[];
  notificarEmail: boolean;
  notificarEmails: string[];
  reunioes: ReuniaoConfig;
  assuntos: AssuntoIa[];
};

const ETAPAS = ["Identidade", "Opções", "Inteligência"];
const AREAS_PADRAO = ["Suporte", "Vendas", "Educação"];

export function downloadTexto(conteudo: string, nome: string, tipo = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

type Preview = { titulo: string; texto: string; resumo: string[] };

export function AgentWizardDialog({
  form,
  setForm,
  areasExistentes,
  geminiConfigurado,
  salvando,
  onSalvar,
  onExcluir,
  excluindo = false,
  emailConta,
}: {
  emailConta?: string;
  onExcluir?: (id: string) => void;
  excluindo?: boolean;
  form: FormState | null;
  setForm: React.Dispatch<React.SetStateAction<FormState | null>>;
  areasExistentes: string[];
  geminiConfigurado: boolean;
  salvando: boolean;
  onSalvar: (f: FormState) => void;
}) {
  const [etapa, setEtapa] = useState(0);
  const [capturaAtiva, setCapturaAtiva] = useState(false);
  const [campoAberto, setCampoAberto] = useState(false);
  const [campoNome, setCampoNome] = useState("");
  const [campoIndice, setCampoIndice] = useState<number | null>(null);
  const [areaAberta, setAreaAberta] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [gerarAberto, setGerarAberto] = useState(false);
  const [negocio, setNegocio] = useState({ empresa: "", oferta: "", publico: "", horario: "", precos: "", regras: "", objetivo: "" });
  const assistir = useServerFn(assistirPromptAgente);
  const dividir = useServerFn(dividirPromptAgente);
  const [divisaoAberta, setDivisaoAberta] = useState(false);
  const [opcoesDivisaoAbertas, setOpcoesDivisaoAbertas] = useState(false);
  const [dividindo, setDividindo] = useState(false);
  const [divisao, setDivisao] = useState<{ geral: string; assuntos: AssuntoIa[] } | null>(null);
  const executarDivisao = async () => {
    if (!form) return;
    setDividindo(true);
    try {
      setDivisao(await dividir({ data: { texto: form.knowledge } }));
      setDivisaoAberta(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível dividir o prompt.");
    } finally {
      setDividindo(false);
    }
  };
  const consultarModelo = useServerFn(statusModeloNotificacao);
  const [modelo, setModelo] = useState<string | null>(null);
  const [checandoModelo, setChecandoModelo] = useState(false);
  const aberto = form !== null;
  useEffect(() => {
    if (!aberto) return;
    setCapturaAtiva(Boolean(form?.captureFields.some((campo) => campo.trim())));
    setCampoAberto(false);
    setCampoNome("");
    setCampoIndice(null);
  }, [aberto, form?.id]);
  const verificarModelo = async () => {
    setChecandoModelo(true);
    try { setModelo((await consultarModelo()).status); } catch { setModelo("ERRO"); } finally { setChecandoModelo(false); }
  };
  useEffect(() => { if (aberto && modelo !== "APPROVED") void verificarModelo(); }, [aberto]);
  const modeloAprovado = modelo === "APPROVED";
  const [carregandoIa, setCarregandoIa] = useState<"melhorar" | "gerar" | null>(null);

  const fechar = () => {
    setForm(null);
    setEtapa(0);
    setOpcoesDivisaoAbertas(false);
    setCampoAberto(false);
  };

  const areas = Array.from(new Set([...AREAS_PADRAO, ...areasExistentes].map((a) => a.trim()).filter(Boolean)));
  const areasFiltradas = form ? areas.filter((a) => a.toLowerCase().includes(form.area.toLowerCase()) && a !== form.area) : [];

  const validarEtapa = (i: number) => {
    if (i === 0 && form && form.name.trim().length < 2) return "Informe o nome do assistente.";
    if (i === 0 && form && !form.area.trim()) return "Informe a área.";
    return null;
  };

  const chamarIa = async (modo: "melhorar" | "gerar", texto: string) => {
    setCarregandoIa(modo);
    try {
      const r = await assistir({ data: { modo, texto } });
      setPreview({ titulo: modo === "melhorar" ? "Prompt melhorado" : "Prompt gerado", texto: r.texto, resumo: r.resumo });
      setGerarAberto(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível usar a IA.");
    } finally {
      setCarregandoIa(null);
    }
  };

  const gerar = () => {
    const linhas = [
      ["Empresa", negocio.empresa],
      ["O que vende / serviço", negocio.oferta],
      ["Público", negocio.publico],
      ["Horário de atendimento", negocio.horario],
      ["Preços e condições", negocio.precos],
      ["Regras e o que a IA não pode fazer", negocio.regras],
      ["Objetivo do atendimento", negocio.objetivo],
    ].filter(([, v]) => v.trim());
    if (!negocio.empresa.trim() || !negocio.oferta.trim()) return toast.error("Informe ao menos a empresa e o que ela vende.");
    void chamarIa("gerar", `Nome do assistente: ${form?.name || "Assistente"}\nÁrea: ${form?.area || ""}\n${linhas.map(([k, v]) => `${k}: ${v}`).join("\n")}`);
  };

  return (
    <>
      <Dialog open={Boolean(form)} onOpenChange={(open) => !open && fechar()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar assistente" : "Criar assistente"}</DialogTitle>
            <DialogDescription>Etapa {etapa + 1} de {ETAPAS.length} · {ETAPAS[etapa]}</DialogDescription>
          </DialogHeader>
          <ol className="flex flex-wrap gap-2" aria-label="Etapas">
            {ETAPAS.map((nome, i) => (
              <li key={nome}>
                <Button
                  type="button"
                  size="sm"
                  variant={i === etapa ? "default" : "outline"}
                  aria-current={i === etapa ? "step" : undefined}
                  disabled={!form?.id && i > etapa}
                  onClick={() => setEtapa(i)}
                >
                  {i + 1}. {nome}
                </Button>
              </li>
            ))}
          </ol>
          {form ? (
            <div className="grid gap-4 py-2">
              {etapa === 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nome" htmlFor="ag-nome"><Input id="ag-nome" value={form.name} placeholder="Luna" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                  <Field label="IA utilizada" htmlFor="ag-ia">
                    <Input id="ag-ia" value="Gemini" disabled />
                    {!geminiConfigurado ? <p className="text-sm font-medium text-destructive">A chave da API do Gemini não está configurada. Preencha em <Link to="/chaves-api" className="underline underline-offset-4 hover:no-underline">menu Outros → Integrações</Link> antes de salvar o assistente.</p> : null}
                  </Field>
                  <Field label="Área" htmlFor="ag-area">
                    <div className="relative">
                      <Input
                        id="ag-area"
                        value={form.area}
                        maxLength={60}
                        autoComplete="off"
                        placeholder="Ex.: Vendas"
                        onFocus={() => setAreaAberta(true)}
                        onBlur={() => setTimeout(() => setAreaAberta(false), 150)}
                        onChange={(e) => setForm({ ...form, area: e.target.value })}
                      />
                      {areaAberta && areasFiltradas.length ? (
                        <ul role="listbox" className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md">
                          {areasFiltradas.map((a) => (
                            <li key={a}>
                              <button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left text-sm hover:bg-accent" onMouseDown={(e) => { e.preventDefault(); setForm({ ...form, area: a }); setAreaAberta(false); }}>{a}</button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </Field>
                  <Field label="Idioma">
                    <Select value={form.language} onValueChange={(language) => setForm({ ...form, language: language as FormState["language"] })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{[["pt-BR", "Português (Brasil)"], ["en", "Inglês"], ["es", "Espanhol"], ["fr", "Francês"], ["it", "Italiano"], ["de", "Alemão"]].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                </div>
              ) : null}

              {etapa === 1 ? (
                <>
                  <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
                    <div>
                      <Label htmlFor="auto-atender">IA sempre começar a conversa como ativa</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Ligado: toda conversa começa com a IA ativa. Desligado: a IA só responde quando você ativar o botão "IA" na conversa.</p>
                    </div>
                    <Switch id="auto-atender" checked={form.autoAtender} onCheckedChange={(autoAtender) => setForm({ ...form, autoAtender })} />
                  </div>
                  <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
                    <div>
                      <Label htmlFor="assinar-nome">Nome no topo da mensagem</Label>
                      <p className="mt-1 text-xs text-muted-foreground">Ligado: as respostas da IA começam com o nome do assistente em negrito.</p>
                    </div>
                    <Switch id="assinar-nome" checked={form.assinarNome} onCheckedChange={(assinarNome) => setForm({ ...form, assinarNome })} />
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Label htmlFor="retorno-ausencia">Retornar contato após ausência</Label>
                        <p className="mt-1 text-xs text-muted-foreground">Retomar a conversa com alguma mensagem após o período de <span className="font-semibold text-destructive">no máximo 24h</span>. Os valores preenchidos abaixo serão quantas horas após a última mensagem. <span className="font-semibold text-destructive">Os envios acontecem só em horário comercial, das 9h às 18h</span>; se o horário cair fora disso, a IA espera até as 9h para enviar. A IA lê as últimas mensagens e retoma a conversa com base nelas.</p>
                      </div>
                      <Switch id="retorno-ausencia" checked={form.retornoAusencia} onCheckedChange={(retornoAusencia) => setForm({ ...form, retornoAusencia, retornoHoras: retornoAusencia && form.retornoHoras.length === 0 ? [""] : form.retornoHoras })} />
                    </div>
                    {form.retornoAusencia ? (
                      <div className="mt-3 grid gap-2">
                        {form.retornoHoras.map((h, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <Input type="number" min={1} max={24} className="w-28" value={h} placeholder="Ex.: 2" aria-label={`Horas do retorno ${i + 1}`} onChange={(e) => { const v = e.target.value === "" ? "" : String(Math.min(24, Math.max(1, Math.round(Number(e.target.value))))); const lista = [...form.retornoHoras]; lista[i] = v; setForm({ ...form, retornoHoras: lista }); }} />
                            <span className="text-sm text-muted-foreground">horas após a última mensagem</span>
                            <Button type="button" variant="ghost" size="icon" aria-label="Remover horário" title="Remover horário" onClick={() => setForm({ ...form, retornoHoras: form.retornoHoras.filter((_, j) => j !== i) })}><Trash2 /></Button>
                          </div>
                        ))}
                        <Button type="button" variant="outline" size="icon" aria-label="Adicionar horário" title="Adicionar horário" onClick={() => setForm({ ...form, retornoHoras: [...form.retornoHoras, ""] })}><Plus /></Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Label htmlFor="notificar-whatsapp">Notificar por WhatsApp</Label>
                        <p className="mt-1 text-xs text-muted-foreground">Quando o cliente responder todas as perguntas do script, enviamos os dados coletados para os números abaixo. Se a IA não souber responder ou o cliente pedir um atendente, enviamos o telefone dele e um resumo do que houve na conversa. </p>
                        {!modeloAprovado ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2" role="status">
                            <span style={{ fontSize: "var(--text-xs)", color: "var(--muted-foreground)" }}>
                              {checandoModelo ? "Verificando o modelo de notificação na Meta." : modelo === "SEM_CONTA" ? "Conecte um número de WhatsApp para iniciar os envios." : modelo === "REJECTED" ? "A Meta recusou o modelo de notificação. Os envios aguardam aprovação." : modelo === "ERRO" ? "Não foi possível verificar a aprovação do modelo na Meta. Tente atualizar." : "Aguardando aprovação da Meta para início dos envios."} Você pode ativar e salvar a configuração agora.
                            </span>
                            <PromptButton type="button" variant="outline" size="sm" disabled={checandoModelo} onClick={() => void verificarModelo()}>{checandoModelo ? <Loader2 className="animate-spin" /> : null}Atualizar</PromptButton>
                          </div>
                        ) : null}
                      </div>
                      <NotificationSwitch id="notificar-whatsapp" checked={form.notificarWhatsapp} onChange={(event) => { const notificarWhatsapp = event.target.checked; setForm({ ...form, notificarWhatsapp, notificarWhatsappNumeros: notificarWhatsapp && form.notificarWhatsappNumeros.length === 0 ? [""] : form.notificarWhatsappNumeros }); }} />
                    </div>
                    {form.notificarWhatsapp ? (
                      <div className="mt-3 grid gap-2">
                        {form.notificarWhatsappNumeros.map((v, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <Input type="tel" className="max-w-xs" value={v} placeholder="Ex.: (11) 99999-9999" aria-label={`Número de WhatsApp ${i + 1}`} onChange={(e) => { const l = [...form.notificarWhatsappNumeros]; l[i] = e.target.value; setForm({ ...form, notificarWhatsappNumeros: l }); }} />
                            <Button type="button" variant="ghost" size="icon" aria-label="Remover" title="Remover" onClick={() => setForm({ ...form, notificarWhatsappNumeros: form.notificarWhatsappNumeros.filter((_, j) => j !== i) })}><Trash2 /></Button>
                          </div>
                        ))}
                        <Button type="button" variant="outline" size="icon" aria-label="Adicionar número" title="Adicionar número" onClick={() => setForm({ ...form, notificarWhatsappNumeros: [...form.notificarWhatsappNumeros, ""] })}><Plus /></Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Label htmlFor="notificar-email">Notificar por e-mail</Label>
                        <p className="mt-1 text-xs text-muted-foreground">Mesma regra do WhatsApp, enviada para os e-mails abaixo. O primeiro vem com o e-mail da sua conta e pode ser alterado.</p>
                      </div>
                      <Switch id="notificar-email" checked={form.notificarEmail} onCheckedChange={(notificarEmail) => setForm({ ...form, notificarEmail, notificarEmails: notificarEmail && form.notificarEmails.length === 0 ? [emailConta ?? ""] : form.notificarEmails })} />
                    </div>
                    {form.notificarEmail ? (
                      <div className="mt-3 grid gap-2">
                        {form.notificarEmails.map((v, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <Input type="email" className="max-w-xs" value={v} placeholder="nome@empresa.com" aria-label={`E-mail ${i + 1}`} onChange={(e) => { const l = [...form.notificarEmails]; l[i] = e.target.value; setForm({ ...form, notificarEmails: l }); }} />
                            <Button type="button" variant="ghost" size="icon" aria-label="Remover" title="Remover" onClick={() => setForm({ ...form, notificarEmails: form.notificarEmails.filter((_, j) => j !== i) })}><Trash2 /></Button>
                          </div>
                        ))}
                        <Button type="button" variant="outline" size="icon" aria-label="Adicionar e-mail" title="Adicionar e-mail" onClick={() => setForm({ ...form, notificarEmails: [...form.notificarEmails, ""] })}><Plus /></Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <Label htmlFor="reunioes-auto">Reuniões automáticas</Label>
                        <p className="mt-1 text-xs text-muted-foreground">Ligado: quando o cliente quiser marcar, a IA consulta os horários livres da sua agenda (Google Agenda conectado ou agenda do painel), pergunta "Posso marcar nossa reunião dia DD/MM às HH:MM?" e só agenda depois que o cliente confirmar. Desligado: a IA nunca marca horários.</p>
                      </div>
                      <Switch id="reunioes-auto" checked={form.reunioes.ativo} onCheckedChange={(ativo) => setForm({ ...form, reunioes: { ...form.reunioes, ativo } })} />
                    </div>
                    {form.reunioes.ativo ? (
                      <div className="mt-3 grid gap-3">
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Dias de atendimento">
                          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((dia, d) => {
                            const marcado = form.reunioes.dias.includes(d);
                            return (
                              <Button key={dia} type="button" size="sm" variant={marcado ? "default" : "outline"} aria-pressed={marcado} onClick={() => setForm({ ...form, reunioes: { ...form.reunioes, dias: marcado ? form.reunioes.dias.filter((x) => x !== d) : [...form.reunioes.dias, d].sort() } })}>{dia}</Button>
                            );
                          })}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="grid gap-1"><Label htmlFor="reuniao-inicio">Início do atendimento</Label><Input id="reuniao-inicio" type="time" value={form.reunioes.inicio} onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, inicio: e.target.value } })} /></div>
                          <div className="grid gap-1"><Label htmlFor="reuniao-fim">Fim do atendimento</Label><Input id="reuniao-fim" type="time" value={form.reunioes.fim} onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, fim: e.target.value } })} /></div>
                          <div className="grid gap-1"><Label htmlFor="reuniao-duracao">Duração (minutos)</Label><Input id="reuniao-duracao" type="number" min={15} max={480} step={15} value={form.reunioes.duracao} onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, duracao: Math.min(480, Math.max(15, Math.round(Number(e.target.value) || 15))) } })} /></div>
                          <div className="grid gap-1"><Label htmlFor="reuniao-antecedencia">Antecedência mínima (horas)</Label><Input id="reuniao-antecedencia" type="number" min={0} max={168} value={form.reunioes.antecedenciaHoras} onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, antecedenciaHoras: Math.min(168, Math.max(0, Math.round(Number(e.target.value) || 0))) } })} /></div>
                          <div className="grid gap-1"><Label htmlFor="reuniao-intervalo">Intervalo entre compromissos (minutos)</Label><Input id="reuniao-intervalo" type="number" min={0} max={240} step={5} value={form.reunioes.intervalo} onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, intervalo: Math.min(240, Math.max(0, Math.round(Number(e.target.value) || 0))) } })} /></div>
                        </div>
                        <div style={{ display: "grid", gap: "var(--space-2)" }}>
                          <label htmlFor="reuniao-link-padrao" style={{ fontSize: "var(--text-sm)", fontWeight: "var(--weight-medium)" }}>Link padrão da reunião</label>
                          <PromptInput id="reuniao-link-padrao" type="url" maxLength={2000} value={form.reunioes.linkPadrao ?? ""} placeholder="https://meet.google.com/..." onChange={(e) => setForm({ ...form, reunioes: { ...form.reunioes, linkPadrao: e.target.value } })} />
                          <p style={{ fontSize: "var(--text-xs)", color: "var(--muted-foreground)" }}>Sem o Google Agenda conectado, este link será enviado na confirmação e nos lembretes. Use uma sala própria do Meet, Zoom ou Teams que permita reutilizar o link.</p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <PromptCard>
                    <div style={{ display: "grid", gap: "var(--space-3)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-4)" }}>
                      <label htmlFor="captura-ativa" style={{ fontSize: "var(--text-sm)", fontWeight: "var(--weight-medium)" }}>Captura de dados <CaptureBadge>Beta</CaptureBadge></label>
                      <NotificationSwitch id="captura-ativa" checked={capturaAtiva} onChange={(event) => setCapturaAtiva(event.target.checked)} />
                    </div>
                    {capturaAtiva ? (
                      <>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                          {form.captureFields.map((campo, i) => (
                            <div key={i} style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", maxWidth: "100%" }}>
                              <CaptureBadge><span style={{ overflowWrap: "anywhere" }}>{campo || "Campo sem nome"}</span></CaptureBadge>
                              <PromptButton type="button" variant="ghost" size="icon" aria-label={`Editar campo ${campo}`} title="Editar campo" onClick={() => { setCampoIndice(i); setCampoNome(campo); setCampoAberto(true); }}><Pencil aria-hidden="true" /></PromptButton>
                              <PromptButton type="button" variant="ghost" size="icon" aria-label={`Remover campo ${campo}`} title="Remover campo" onClick={() => setForm({ ...form, captureFields: form.captureFields.filter((_, j) => j !== i) })}><Trash2 aria-hidden="true" /></PromptButton>
                            </div>
                          ))}
                        </div>
                        <div><PromptButton type="button" variant="outline" size="sm" disabled={form.captureFields.length >= 20} onClick={() => { setCampoIndice(null); setCampoNome(""); setCampoAberto(true); }}><Plus aria-hidden="true" />Adicionar campo</PromptButton></div>
                      </>
                    ) : null}
                    </div>
                  </PromptCard>
                </>
              ) : null}

              {etapa === 2 ? (
                <>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <PromptButton variant="outline" size="sm" disabled={!geminiConfigurado || dividindo || form.knowledge.trim().length < 200} title={form.knowledge.trim().length < 200 ? "Cole um prompt com pelo menos 200 caracteres" : undefined} onClick={() => setDivisaoAberta(true)}><Split aria-hidden="true" />Assistente de prompt</PromptButton>
                  </div>
                  <Field label="Prompt" htmlFor="ag-intel">
                    <PromptTextarea id="ag-intel" rows={6} value={form.knowledge} placeholder="Identidade do assistente, boas-vindas e regras gerais do atendimento." onChange={(e) => setForm({ ...form, knowledge: e.target.value })} />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">{form.knowledge.length.toLocaleString("pt-BR")}/60.000 caracteres</span>
                      {form.knowledge.length > 10000 ? <span className="text-xs" style={{ color: "var(--warning)" }}>O prompt está funcionando, porém recomendamos utilizar o assistente para otimizar os gastos.</span> : null}
                    </div>
                  </Field>
                  <Field label="Quando transferir para um atendente" htmlFor="ag-redir">
                    <PromptTextarea id="ag-redir" rows={3} value={form.quandoRedirecionar} placeholder="Ex.: quando o cliente pedir para falar com uma pessoa ou quiser fechar negócio." onChange={(e) => setForm({ ...form, quandoRedirecionar: e.target.value })} />
                  </Field>
                  <div style={{ display: "grid", gap: "var(--space-3)" }}>
                    <h3 style={{ fontSize: "var(--text-sm)", fontWeight: "var(--weight-semibold)" }}>Divisões por assunto</h3>
                    {form.assuntos.map((a, i) => {
                      const mudar = (parcial: Partial<AssuntoIa>) => setForm({ ...form, assuntos: form.assuntos.map((x, j) => (j === i ? { ...x, ...parcial } : x)) });
                      return (
                        <PromptCard key={i}>
                          <div style={{ display: "grid", gap: "var(--space-2)" }}>
                          <div style={{ display: "flex", alignItems: "flex-end", gap: "var(--space-2)" }}>
                            <Field label="Nome do assunto" htmlFor={`ass-nome-${i}`}>
                              <PromptInput id={`ass-nome-${i}`} value={a.nome} maxLength={80} placeholder="Ex.: Financiamento" onChange={(e) => mudar({ nome: e.target.value })} />
                            </Field>
                            <PromptButton variant="ghost" size="icon" aria-label="Remover assunto" title="Remover assunto" onClick={() => setForm({ ...form, assuntos: form.assuntos.filter((_, j) => j !== i) })}><Trash2 aria-hidden="true" /></PromptButton>
                          </div>
                          <Field label="Instruções do assunto" htmlFor={`ass-inst-${i}`}>
                            <PromptTextarea id={`ass-inst-${i}`} rows={5} value={a.instrucoes} maxLength={20000} placeholder="Ex.: Pergunte o valor do imóvel, a entrada e a renda..." onChange={(e) => mudar({ instrucoes: e.target.value })} />
                          </Field>
                          </div>
                        </PromptCard>
                      );
                    })}
                    <button
                      type="button"
                      aria-expanded={opcoesDivisaoAbertas}
                      aria-controls="opcoes-divisao"
                      onClick={() => setOpcoesDivisaoAbertas((abertas) => !abertas)}
                      className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border/60 text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
                    >
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-primary"><Plus aria-hidden="true" /></span>
                      <span className="text-sm font-medium">Adicionar assunto</span>
                    </button>
                    {opcoesDivisaoAbertas ? (
                      <div id="opcoes-divisao" role="group" aria-label="Opções de divisão" style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                        <PromptButton variant="outline" size="sm" disabled={form.assuntos.length >= 20} onClick={() => { setForm({ ...form, assuntos: [...form.assuntos, { nome: "", gatilhos: "", instrucoes: "" }] }); setOpcoesDivisaoAbertas(false); }}><Plus aria-hidden="true" />Adicionar assunto manualmente</PromptButton>
                        <PromptButton variant="outline" size="sm" disabled={!geminiConfigurado || dividindo || form.knowledge.trim().length < 200} onClick={() => { setOpcoesDivisaoAbertas(false); setDivisaoAberta(true); }}><Split aria-hidden="true" />Dividir prompt com IA</PromptButton>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            {form?.id && onExcluir ? (
              <Button
                variant="destructive"
                className="sm:mr-auto"
                disabled={excluindo}
                onClick={() => { if (form.id && window.confirm(`Excluir o assistente "${form.name}"? Essa ação não pode ser desfeita.`)) onExcluir(form.id); }}
              >
                {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}Excluir assistente
              </Button>
            ) : null}
            {etapa > 0 ? <Button variant="outline" onClick={() => setEtapa(etapa - 1)}>Voltar</Button> : <Button variant="outline" onClick={fechar}>Cancelar</Button>}
            {etapa < ETAPAS.length - 1 ? (
              <Button onClick={() => { const erro = validarEtapa(etapa); if (erro) return toast.error(erro); setEtapa(etapa + 1); }}>Próximo</Button>
            ) : (
              <Button disabled={!form || salvando || !geminiConfigurado} onClick={() => { const erro = validarEtapa(0); if (erro) { setEtapa(0); return toast.error(erro); } if (form) onSalvar({ ...form, captureFields: camposCapturaParaSalvar(capturaAtiva, form.captureFields) }); }}>
                {salvando ? <Loader2 className="animate-spin" /> : null}Salvar assistente
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={campoAberto && aberto} onOpenChange={setCampoAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{campoIndice === null ? "Adicionar campo" : "Editar campo"}</DialogTitle>
            <DialogDescription>Dados de captura</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!form || !campoNome.trim()) return;
            if (campoIndice === null && form.captureFields.length >= 20) return;
            const captureFields = campoIndice === null ? [...form.captureFields, campoNome.trim()] : form.captureFields.map((campo, i) => i === campoIndice ? campoNome.trim() : campo);
            setForm({ ...form, captureFields });
            setCampoAberto(false);
          }} style={{ display: "grid", gap: "var(--space-4)" }}>
            <div style={{ display: "grid", gap: "var(--space-2)" }}>
              <label htmlFor="captura-campo-nome" style={{ fontSize: "var(--text-sm)", fontWeight: "var(--weight-medium)" }}>Nome do dado</label>
              <PromptInput id="captura-campo-nome" autoFocus maxLength={60} placeholder="Ex.: E-mail, Cidade, Renda" value={campoNome} onChange={(event) => setCampoNome(event.target.value)} />
            </div>
            <DialogFooter>
              <PromptButton type="button" variant="outline" onClick={() => setCampoAberto(false)}>Cancelar</PromptButton>
              <PromptButton type="submit" disabled={!campoNome.trim()}>{campoIndice === null ? "Adicionar" : "Salvar campo"}</PromptButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={divisaoAberta} onOpenChange={(o) => !dividindo && setDivisaoAberta(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Otimizar prompt com IA</DialogTitle>
            <DialogDescription>Nós vamos ler o seu prompt e dividi-lo em diferentes agentes. Isso não impacta e não muda nada no formato de atendimento. Porém, cada um dos agentes terá sua própria memória. Assim, sempre que uma mensagem for enviada e o agente responder, ele gastará menos tokens da IA.</DialogDescription>
          </DialogHeader>
          {form ? (() => {
            const c = estimarCustoDivisao(form.knowledge.length);
            return (
              <div className="space-y-2 text-sm">
                <p>Tamanho do prompt: <strong>{form.knowledge.length.toLocaleString("pt-BR")} caracteres</strong> (~{c.tokensEntrada.toLocaleString("pt-BR")} tokens)</p>
                <p>Custo estimado: <strong>{formatarReais(c.minimoReais)} a {formatarReais(c.maximoReais)}</strong></p>
                <p className="text-xs text-muted-foreground">Cobrado uma única vez na sua chave do Gemini. Valor aproximado, com dólar a R$ 5,80. Pode levar até 1 minuto. Você revisa o resultado antes de aplicar.</p>
              </div>
            );
          })() : null}
          <DialogFooter>
            <Button variant="outline" disabled={dividindo} onClick={() => setDivisaoAberta(false)}>Cancelar</Button>
            <Button disabled={dividindo} onClick={executarDivisao}>{dividindo ? <Loader2 className="animate-spin" /> : <Split />}{dividindo ? "Organizando..." : "Confirmar e organizar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(divisao)} onOpenChange={(o) => !o && setDivisao(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Resultado da organização</DialogTitle><DialogDescription>Ao aplicar, as instruções gerais serão substituídas e os assuntos abaixo serão adicionados.</DialogDescription></DialogHeader>
          {divisao ? (
            <div className="space-y-3 text-sm">
              <p className="font-medium">Instruções gerais ({divisao.geral.length.toLocaleString("pt-BR")} caracteres)</p>
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border border-border p-3 text-xs">{divisao.geral}</pre>
              <p className="font-medium">{divisao.assuntos.length} assunto(s)</p>
              {divisao.assuntos.map((a, i) => (
                <div key={i} className="rounded-md border border-border p-3">
                  <p className="font-medium">{a.nome}</p>
                  <p className="text-xs text-muted-foreground">{a.instrucoes.length.toLocaleString("pt-BR")} caracteres de instruções</p>
                </div>
              ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDivisao(null)}>Descartar</Button>
            <Button onClick={() => { if (divisao && form && form.assuntos.length + divisao.assuntos.length > 20) { toast.error(`O limite é de 20 assuntos. Você já tem ${form.assuntos.length} e a divisão criou ${divisao.assuntos.length}. Remova alguns assuntos antes de aplicar.`); return; } if (divisao) { setForm((f) => f ? { ...f, knowledge: divisao.geral || f.knowledge, assuntos: [...f.assuntos, ...divisao.assuntos] } : f); toast.success("Prompt organizado em assuntos. Revise e salve o assistente."); } setDivisao(null); }}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={gerarAberto} onOpenChange={setGerarAberto}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>Gerar prompt</DialogTitle><DialogDescription>Conte sobre o seu negócio. A IA monta a inteligência e mostra antes de aplicar.</DialogDescription></DialogHeader>
          <div className="grid gap-3">
            {([
              ["empresa", "Nome da empresa", false],
              ["oferta", "O que vende / qual serviço", true],
              ["publico", "Público atendido", false],
              ["horario", "Horário de atendimento", false],
              ["precos", "Preços e condições", true],
              ["regras", "Regras e o que a IA não pode fazer", true],
              ["objetivo", "Objetivo do atendimento", true],
            ] as const).map(([k, label, longo]) => (
              <Field key={k} label={label} htmlFor={`neg-${k}`}>
                {longo ? <Textarea id={`neg-${k}`} rows={2} value={negocio[k]} onChange={(e) => setNegocio({ ...negocio, [k]: e.target.value })} /> : <Input id={`neg-${k}`} value={negocio[k]} onChange={(e) => setNegocio({ ...negocio, [k]: e.target.value })} />}
              </Field>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGerarAberto(false)}>Cancelar</Button>
            <Button disabled={carregandoIa !== null} onClick={gerar}>{carregandoIa === "gerar" ? <Loader2 className="animate-spin" /> : <Wand2 />}Gerar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>{preview?.titulo}</DialogTitle><DialogDescription>Veja como ficaria antes de aplicar.</DialogDescription></DialogHeader>
          {preview?.resumo.length ? (
            <div className="flex flex-wrap gap-1.5">{preview.resumo.map((r) => <Badge key={r} variant="secondary">{r}</Badge>)}</div>
          ) : null}
          <div className={`grid gap-3 ${form?.knowledge.trim() ? "md:grid-cols-2" : ""}`}>
            {form?.knowledge.trim() ? (
              <div className="space-y-1.5"><p className="text-xs font-medium text-muted-foreground">Atual</p><pre className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border border-border p-3 text-xs">{form.knowledge}</pre></div>
            ) : null}
            <div className="space-y-1.5"><p className="text-xs font-medium text-muted-foreground">Novo</p><pre className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border border-primary/40 p-3 text-xs">{preview?.texto}</pre></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>Manter atual</Button>
            <Button onClick={() => { if (preview) setForm((f) => (f ? { ...f, knowledge: preview.texto } : f)); setPreview(null); toast.success("Inteligência atualizada. Lembre de salvar."); }}>Usar esta versão</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={htmlFor}>{label}</Label>{children}</div>;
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
  if (nome.endsWith(".doc")) throw new Error("Arquivos .doc antigos não podem ser lidos. No Word, use Salvar como → .docx e envie de novo.");
  throw new Error("Formato não suportado. Envie .txt ou .docx.");
}
