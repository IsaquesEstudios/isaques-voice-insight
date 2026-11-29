import { createFileRoute } from "@tanstack/react-router";
import { WhatsappNavegacao, RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, FileText, Info, Loader2, Plus, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  criarTemplateWhatsapp,
  enviarArquivoTemplate,
  excluirTemplateWhatsapp,
  listarTemplatesWhatsapp,
} from "@/lib/whatsapp-templates.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";

export const Route = createFileRoute("/_authenticated/whatsapp-templates")({
  head: () => ({
    meta: [
      { title: "Templates do WhatsApp — Omniasyn" },
      {
        name: "description",
        content: "Crie e acompanhe os templates de mensagem vinculados ao seu número de WhatsApp.",
      },
      { property: "og:title", content: "Templates do WhatsApp — Omniasyn" },
      {
        property: "og:description",
        content: "Cadastre templates aprovados pela Meta direto do painel Omniasyn.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TemplatesPage,
});

const CATEGORIAS: Record<string, string> = {
  MARKETING: "Marketing",
  UTILITY: "Utilidade",
  AUTHENTICATION: "Autenticação",
};

const STATUS: Record<string, { texto: string; cor: string }> = {
  APPROVED: { texto: "Aprovado", cor: "bg-emerald-500/15 text-emerald-600" },
  PENDING: { texto: "Em análise", cor: "bg-amber-500/15 text-amber-600" },
  REJECTED: { texto: "Rejeitado", cor: "bg-destructive/15 text-destructive" },
  PAUSED: { texto: "Pausado", cor: "bg-muted text-muted-foreground" },
  DISABLED: { texto: "Desativado", cor: "bg-muted text-muted-foreground" },
};

type Botao =
  | { type: "QUICK_REPLY"; text: string }
  | { type: "URL"; text: string; url: string; example?: string[] }
  | { type: "PHONE_NUMBER"; text: string; phone_number: string }
  | { type: "COPY_CODE"; example: string };

type Form = {
  wabaId: string;
  name: string;
  language: string;
  category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  headerTipo: "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION";
  headerTexto: string;
  headerExemplo: string;
  headerHandle: string;
  headerArquivo: string;
  body: string;
  bodyExemplos: string[];
  footer: string;
  botoes: Botao[];
};

const vazio: Form = {
  wabaId: "",
  name: "",
  language: "pt_BR",
  category: "MARKETING",
  headerTipo: "NONE",
  headerTexto: "",
  headerExemplo: "",
  headerHandle: "",
  headerArquivo: "",
  body: "",
  bodyExemplos: [],
  footer: "",
  botoes: [],
};

function contarVariaveis(texto: string) {
  return (texto.match(/\{\{\s*\d+\s*\}\}/g) ?? []).length;
}

function arquivoParaBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

function TemplatesPage() {
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [form, setForm] = useState<Form>(vazio);
  const [numeroId, setNumeroId] = useState("");
  const [numeroCriacaoId, setNumeroCriacaoId] = useState("");
  const inputArquivo = useRef<HTMLInputElement>(null);

  const numeros = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listarNumerosWhatsapp() });
  const listaNumeros = numeros.data ?? [];
  const numeroSelecionado = listaNumeros.find((n) => n.phone_number_id === numeroId);
  const templates = useQuery({
    queryKey: ["whatsapp-templates", numeroId],
    queryFn: () => listarTemplatesWhatsapp({ data: { phoneNumberId: numeroId } }),
    enabled: Boolean(numeroSelecionado),
  });
  const rotulo = (n: (typeof listaNumeros)[number]) => n.nome?.trim() || n.display_phone_number || n.phone_number_id;

  const criar = useMutation({
    mutationFn: async () => {
      const variaveis = contarVariaveis(form.body);
      const nome = form.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (!nome) throw new Error("Dê um nome ao template (ex.: lembrete_consulta).");
      const numerosUsados = (form.body.match(/\{\{\s*(\d+)\s*\}\}/g) ?? []).map((v) =>
        Number(v.replace(/\D/g, "")),
      );
      const unicos = [...new Set(numerosUsados)].sort((a, b) => a - b);
      if (unicos.some((n, i) => n !== i + 1)) {
        throw new Error(
          "As variáveis do corpo precisam começar em {{1}} e seguir em ordem ({{1}}, {{2}}, {{3}}...). Exemplo: troque {{2}} por {{1}} se for a única.",
        );
      }
      return criarTemplateWhatsapp({
        data: {
          wabaId: form.wabaId,
          name: nome,
          language: form.language,
          category: form.category,
          headerTipo: form.headerTipo,
          headerTexto: form.headerTexto || undefined,
          headerExemplo: form.headerExemplo || undefined,
          headerHandle: form.headerHandle || undefined,
          body: form.body,
          bodyExemplos: form.bodyExemplos.slice(0, variaveis),
          footer: form.footer || undefined,
          botoes: form.botoes,
        },
      });
    },
    onSuccess: () => {
      toast.success("Template enviado para análise da Meta.");
      setAberto(false);
      setForm(vazio);
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-templates"] });
    },
    onError: (erro: Error) => {
      let msg = erro.message;
      try {
        const lista = JSON.parse(msg) as { message?: string; path?: string[] }[];
        if (Array.isArray(lista) && lista[0]?.message) msg = lista.map((i) => i.message).join(" ");
      } catch {
        // mensagem já é texto simples
      }
      toast.error(msg);
    },
  });

  const excluir = useMutation({
    mutationFn: (dados: { wabaId: string; name: string }) =>
      excluirTemplateWhatsapp({ data: dados }),
    onSuccess: () => {
      toast.success("Template excluído.");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-templates"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await arquivoParaBase64(file);
      const resposta = await enviarArquivoTemplate({
        data: { nome: file.name, mimeType: file.type, dadosBase64: base64 },
      });
      return { handle: resposta.handle, nome: file.name };
    },
    onSuccess: (dados) => {
      setForm((atual) => ({ ...atual, headerHandle: dados.handle, headerArquivo: dados.nome }));
      toast.success("Arquivo de exemplo enviado.");
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const variaveisCorpo = contarVariaveis(form.body);

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Templates</h1>
            <p className="max-w-3xl text-sm text-muted-foreground">
              Templates são mensagens necessários para disparo de mensagens com usuários que ainda não interagiram com você, eles estão vinculados com seu numero de WhatsApp. Crie ele de maneira flexível e depois configure o envio na pagina de disparos
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => void templates.refetch()}
              disabled={!numeroSelecionado || templates.isFetching}
            >
              {templates.isFetching ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Atualizar
            </Button>
            <Button
              onClick={() => {
                setForm({ ...vazio, wabaId: numeroSelecionado?.waba_id ?? "" });
                setNumeroCriacaoId(numeroId);
                setEtapa(1);
                setAberto(true);
              }}
              disabled={!numeroSelecionado}
            >
              <Plus className="mr-2 h-4 w-4" />
              Novo template
            </Button>
          </div>
        </div>

        <RedesSociaisFaixa navegacao={<WhatsappNavegacao />}>
        <div className="grid gap-[var(--space-2)]">
          <Label>Número de WhatsApp</Label>
          <Select value={numeroId} onValueChange={setNumeroId}>
            <SelectTrigger aria-label="Número de WhatsApp"><SelectValue placeholder="Escolha um número" /></SelectTrigger>
            <SelectContent>{listaNumeros.map((n) => <SelectItem key={n.id} value={n.phone_number_id}>{rotulo(n)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        </RedesSociaisFaixa>
        {templates.isError ? <p role="alert" className="text-sm text-destructive">{templates.error.message}</p> : null}
        {listaNumeros.length === 0 && !numeros.isLoading ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Conecte um número de WhatsApp para gerenciar seus templates.
            </CardContent>
          </Card>
        ) : null}

        {!numeroSelecionado ? null : templates.isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(templates.data ?? []).map((template) => {
              const estado = STATUS[template.status] ?? {
                texto: template.status,
                cor: "bg-muted text-muted-foreground",
              };
              const corpo = template.components.find((c) => c.type === "BODY");
              return (
                <Card key={`${template.wabaId}-${template.id}`}>
                  <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{template.name}</CardTitle>
                      <p className="text-xs text-muted-foreground">{template.language}</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        excluir.mutate({ wabaId: template.wabaId, name: template.name })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">
                        {CATEGORIAS[template.category] ?? template.category}
                      </Badge>
                      <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${estado.cor}`}>
                        {estado.texto}
                      </span>
                    </div>
                    <p className="line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">
                      {corpo?.text ?? "—"}
                    </p>
                    {template.motivo ? (
                      <p className="text-xs text-destructive">Motivo: {template.motivo}</p>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
            {(templates.data ?? []).length === 0 && !templates.isLoading && !templates.isError && Boolean(numeroSelecionado) ? (
              <Card className="md:col-span-2 xl:col-span-3">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  <FileText className="mx-auto mb-2 h-6 w-6" />
                  Nenhum template cadastrado ainda.
                </CardContent>
              </Card>
            ) : null}
          </div>
        )}
      </div>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Novo template</DialogTitle>
            <DialogDescription>A Meta analisa cada template antes de liberar o envio.</DialogDescription>
          </DialogHeader>

          <ol className="grid shrink-0 grid-cols-2 gap-3 border-b pb-4" aria-label="Etapas do template">
            {["Configurações do template", "Corpo da mensagem"].map((titulo, indice) => (
              <li key={titulo} aria-current={etapa === indice + 1 ? "step" : undefined} className={`flex items-center gap-2 text-sm ${etapa === indice + 1 ? "font-medium text-primary" : "text-muted-foreground"}`}>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border ${etapa > indice + 1 ? "border-success bg-success/10 text-success" : etapa === indice + 1 ? "border-primary bg-primary/10" : "border-border"}`}>
                  {etapa > indice + 1 ? <Check className="h-4 w-4" /> : indice + 1}
                </span>
                <span>{titulo}</span>
              </li>
            ))}
          </ol>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
            <h2 className="text-base font-semibold">{etapa === 1 ? "Configurações do template" : "Corpo da mensagem"}</h2>
            {etapa === 1 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Número de WhatsApp</Label>
                <Select value={numeroCriacaoId} onValueChange={(valor) => {
                  const numero = listaNumeros.find((n) => n.phone_number_id === valor);
                  if (!numero) return;
                  setNumeroCriacaoId(valor);
                  setForm({ ...form, wabaId: numero.waba_id });
                }}>
                  <SelectTrigger><SelectValue placeholder="Escolha um número" /></SelectTrigger>
                  <SelectContent>{listaNumeros.map((n) => <SelectItem key={n.id} value={n.phone_number_id}>{rotulo(n)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Nome do template</Label>
                <Input
                  value={form.name}
                  placeholder="lembrete_consulta"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Categoria</Label>
                <Select
                  value={form.category}
                  onValueChange={(valor: Form["category"]) => setForm({ ...form, category: valor })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MARKETING">Marketing</SelectItem>
                    <SelectItem value="UTILITY">Utilidade</SelectItem>
                    <SelectItem value="AUTHENTICATION">Autenticação</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Idioma</Label>
                <Select
                  value={form.language}
                  onValueChange={(valor) => setForm({ ...form, language: valor })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pt_BR">Português (Brasil)</SelectItem>
                    <SelectItem value="en_US">Inglês (EUA)</SelectItem>
                    <SelectItem value="es_ES">Espanhol</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            ) : (
            <>
            <div className="space-y-1.5">
              <Label>Título (opcional)</Label>
              <Select
                value={form.headerTipo}
                onValueChange={(valor: Form["headerTipo"]) =>
                  setForm({ ...form, headerTipo: valor, headerHandle: "", headerArquivo: "" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Sem título</SelectItem>
                  <SelectItem value="TEXT">Texto</SelectItem>
                  <SelectItem value="IMAGE">Imagem</SelectItem>
                  <SelectItem value="VIDEO">Vídeo</SelectItem>
                  <SelectItem value="DOCUMENT">Documento</SelectItem>
                  <SelectItem value="LOCATION">Localização</SelectItem>
                </SelectContent>
              </Select>
              {form.headerTipo === "TEXT" ? (
                <div className="space-y-1.5 pt-2">
                  <Input
                    value={form.headerTexto}
                    placeholder="Ex.: Olá, {{1}}"
                    onChange={(e) => setForm({ ...form, headerTexto: e.target.value })}
                  />
                  {contarVariaveis(form.headerTexto) > 0 ? (
                    <Input
                      value={form.headerExemplo}
                      placeholder="Exemplo para a variável do título"
                      onChange={(e) => setForm({ ...form, headerExemplo: e.target.value })}
                    />
                  ) : null}
                </div>
              ) : null}
              {["IMAGE", "VIDEO", "DOCUMENT"].includes(form.headerTipo) ? (
                <div className="flex items-center gap-2 pt-2">
                  <input
                    ref={inputArquivo}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) upload.mutate(file);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => inputArquivo.current?.click()}
                    disabled={upload.isPending}
                  >
                    {upload.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="mr-2 h-4 w-4" />
                    )}
                    Arquivo de exemplo
                  </Button>
                  {form.headerArquivo ? (
                    <span className="truncate text-xs text-muted-foreground">
                      {form.headerArquivo}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label>Corpo da mensagem</Label>
              <div className="flex items-start gap-2 rounded-md border bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="space-y-2.5">
                  <p>
                    Escreva a mensagem fixa que o cliente vai receber.
                    <br />
                    Onde aparecer
                    <span className="font-mono font-semibold text-foreground"> {"{{1}}"} </span>
                    e
                    <span className="font-mono font-semibold text-foreground"> {"{{2}}"} </span>
                    no texto de exemplo, não digite esses códigos: são
                    <strong className="text-foreground"> valores flexíveis </strong>
                    que você escolhe na hora de enviar o template.
                  </p>
                  <div className="space-y-1 rounded-md border bg-background p-2.5">
                    <p className="font-medium text-foreground">Exemplo:</p>
                    <p>
                      No corpo você escreve:{" "}
                      <span className="font-mono text-foreground">
                        {"Olá {{1}}, sua consulta é em {{2}}."}
                      </span>
                    </p>
                    <p>
                      Ao enviar, informa:{" "}
                      <span className="font-mono text-foreground">{"{{1}} = Maria"}</span>
                      {" e "}
                      <span className="font-mono text-foreground">{"{{2}} = terça às 15h"}</span>
                    </p>
                    <p>
                      O cliente recebe:{" "}
                      <span className="font-mono text-foreground">
                        {"Olá Maria, sua consulta é em terça às 15h."}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
              <Textarea
                rows={5}
                value={form.body}
                placeholder="Olá {{1}}, sua consulta é em {{2}}."
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
              {variaveisCorpo > 0 ? (
                <p className="text-xs font-medium text-muted-foreground">
                  Exemplos para a análise da Meta ({variaveisCorpo}{" "}
                  {variaveisCorpo === 1 ? "variável" : "variáveis"} no corpo):
                </p>
              ) : null}
              {Array.from({ length: variaveisCorpo }).map((_, indice) => (
                <Input
                  key={indice}
                  value={form.bodyExemplos[indice] ?? ""}
                  placeholder={`Exemplo para {{${indice + 1}}}`}
                  onChange={(e) => {
                    const exemplos = [...form.bodyExemplos];
                    exemplos[indice] = e.target.value;
                    setForm({ ...form, bodyExemplos: exemplos });
                  }}
                />
              ))}
            </div>

            <div className="space-y-1.5">
              <Label>Rodapé (opcional)</Label>
              <Input
                value={form.footer}
                maxLength={60}
                onChange={(e) => setForm({ ...form, footer: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label>Botões (opcional)</Label>
              {form.botoes.map((botao, indice) => (
                <div key={indice} className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {botao.type === "QUICK_REPLY"
                      ? "Resposta rápida"
                      : botao.type === "URL"
                        ? "Abrir site"
                        : botao.type === "PHONE_NUMBER"
                          ? "Ligar"
                          : "Copiar código"}
                  </span>
                  {botao.type !== "COPY_CODE" ? (
                    <Input
                      className="w-40"
                      placeholder="Texto do botão"
                      value={botao.text}
                      onChange={(e) => {
                        const botoes = [...form.botoes];
                        botoes[indice] = { ...botao, text: e.target.value } as Botao;
                        setForm({ ...form, botoes });
                      }}
                    />
                  ) : null}
                  {botao.type === "URL" ? (
                    <Input
                      className="w-56"
                      placeholder="https://..."
                      value={botao.url}
                      onChange={(e) => {
                        const botoes = [...form.botoes];
                        botoes[indice] = { ...botao, url: e.target.value };
                        setForm({ ...form, botoes });
                      }}
                    />
                  ) : null}
                  {botao.type === "PHONE_NUMBER" ? (
                    <Input
                      className="w-44"
                      placeholder="+5511999999999"
                      value={botao.phone_number}
                      onChange={(e) => {
                        const botoes = [...form.botoes];
                        botoes[indice] = { ...botao, phone_number: e.target.value };
                        setForm({ ...form, botoes });
                      }}
                    />
                  ) : null}
                  {botao.type === "COPY_CODE" ? (
                    <Input
                      className="w-44"
                      placeholder="Código de exemplo"
                      value={botao.example}
                      onChange={(e) => {
                        const botoes = [...form.botoes];
                        botoes[indice] = { ...botao, example: e.target.value };
                        setForm({ ...form, botoes });
                      }}
                    />
                  ) : null}
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      setForm({ ...form, botoes: form.botoes.filter((_, i) => i !== indice) })
                    }
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm({
                      ...form,
                      botoes: [...form.botoes, { type: "QUICK_REPLY", text: "" }],
                    })
                  }
                >
                  Resposta rápida
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm({
                      ...form,
                      botoes: [...form.botoes, { type: "URL", text: "", url: "" }],
                    })
                  }
                >
                  Abrir site
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm({
                      ...form,
                      botoes: [...form.botoes, { type: "PHONE_NUMBER", text: "", phone_number: "" }],
                    })
                  }
                >
                  Ligar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setForm({ ...form, botoes: [...form.botoes, { type: "COPY_CODE", example: "" }] })
                  }
                >
                  Copiar código
                </Button>
              </div>
            </div>

            <div className="rounded-lg border bg-muted/40 p-4">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Prévia</p>
              <div className="max-w-sm rounded-lg bg-background p-3 text-sm shadow-sm">
                {form.headerTipo === "TEXT" && form.headerTexto ? (
                  <p className="mb-1 font-semibold">
                    {form.headerTexto.replace(/\{\{\s*1\s*\}\}/g, form.headerExemplo || "{{1}}")}
                  </p>
                ) : null}
                {form.headerTipo === "IMAGE" || form.headerTipo === "VIDEO" || form.headerTipo === "DOCUMENT" || form.headerTipo === "LOCATION" ? (
                  <div className="mb-2 flex h-24 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
                    {{ IMAGE: "Imagem", VIDEO: "Vídeo", DOCUMENT: "Documento", LOCATION: "Localização" }[form.headerTipo]}
                  </div>
                ) : null}
                <p className="whitespace-pre-wrap">
                  {form.body
                    ? (() => {
                        let i = 0;
                        return form.body.replace(/\{\{\s*\d+\s*\}\}/g, (m) => form.bodyExemplos[i++] || m);
                      })()
                    : "Corpo da mensagem..."}
                </p>
                {form.footer ? (
                  <p className="mt-1 text-xs text-muted-foreground">{form.footer}</p>
                ) : null}
              </div>
              {form.botoes.length > 0 ? (
                <div className="mt-1 flex max-w-sm flex-col gap-1">
                  {form.botoes.map((b, i) => (
                    <div key={i} className="rounded-lg bg-background p-2 text-center text-sm font-medium text-primary shadow-sm">
                      {b.type === "COPY_CODE" ? "Copiar código" : b.text || "Botão"}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            </>
            )}
          </div>

          <DialogFooter className="shrink-0 border-t pt-4">
            <Button variant="outline" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            {etapa === 1 ? (
              <Button onClick={() => setEtapa(2)}>
                Continuar <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <>
              <Button variant="outline" onClick={() => setEtapa(1)} disabled={criar.isPending}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
              </Button>
            <Button onClick={() => criar.mutate()} disabled={criar.isPending}>
              {criar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Enviar para análise
            </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
