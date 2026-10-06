import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Textarea } from "@/components/ui/textarea";
import { Bell, Loader2, Play, Plus, Send, Trash2, UploadCloud } from "lucide-react";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  criarCampanhaWhatsapp,
  excluirCampanhaWhatsapp,
  excluirLembreteWhatsapp,
  listarCampanhasWhatsapp,
  listarLembretesWhatsapp,
  processarCampanhaAgora,
  salvarLembreteWhatsapp,
  salvarLembretesEmMassa,
} from "@/lib/whatsapp-disparos.functions";
import {
  listarTemplatesWhatsapp,
  type ComponenteTemplate,
} from "@/lib/whatsapp-templates.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";
import { EnvioPorTag } from "@/components/whatsapp/envio-por-tag";

export const Route = createFileRoute("/_authenticated/whatsapp-disparos")({
  head: () => ({
    meta: [
      { title: "Disparos de WhatsApp — Omniasyn" },
      {
        name: "description",
        content: "Crie campanhas em massa e lembretes agendados pelo WhatsApp oficial.",
      },
      { property: "og:title", content: "Disparos de WhatsApp — Omniasyn" },
      {
        property: "og:description",
        content: "Suba sua lista em CSV e dispare modelos aprovados para todos os contatos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DisparosPage,
});

type LinhaCsv = Record<string, string>;

function normalizarTelefone(valor: string) {
  const digitos = (valor ?? "").replace(/\D/g, "");
  if (digitos.length < 8) return null;
  return digitos.startsWith("55") ? digitos : `55${digitos}`;
}

type ContatoLista = { nome: string | null; telefone: string };

/** Extrai nome (opcional) e número de cada linha de texto. */
function contatosDeLinhas(linhas: string[][]): ContatoLista[] {
  const vistos = new Set<string>();
  const saida: ContatoLista[] = [];
  for (const celulas of linhas) {
    const limpas = celulas.map((c) => (c ?? "").trim()).filter(Boolean);
    let telefone: string | null = null;
    const resto: string[] = [];
    for (const c of limpas) {
      const digitos = c.replace(/\D/g, "");
      if (!telefone && digitos.length >= 10 && digitos.length <= 13 && /^[\d\s()+\-.]+$/.test(c)) {
        telefone = normalizarTelefone(c);
      } else resto.push(c);
    }
    if (!telefone) {
      // Linha única: "Maria 11999999999"
      const junto = limpas.join(" ");
      const m = junto.match(/\+?[\d(][\d\s()\-.]{9,18}\d/);
      if (m && m[0].replace(/\D/g, "").length >= 10) {
        telefone = normalizarTelefone(m[0]);
        resto.splice(0, resto.length, junto.replace(m[0], "").replace(/[;,\-–:|]+/g, " ").trim());
      }
    }
    if (!telefone || vistos.has(telefone)) continue;
    vistos.add(telefone);
    const nome = resto.join(" ").trim().slice(0, 120);
    saida.push({ nome: nome || null, telefone });
  }
  return saida;
}

async function lerListaContatos(file: File): Promise<ContatoLista[]> {
  if (file.name.toLowerCase().endsWith(".docx")) {
    const { unzipSync, strFromU8 } = await import("fflate");
    const arquivos = unzipSync(new Uint8Array(await file.arrayBuffer()));
    const xml = arquivos["word/document.xml"];
    if (!xml) throw new Error("Arquivo Word inválido.");
    const texto = strFromU8(xml)
      .replace(/<\/w:tc>/g, "\t")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    return contatosDeLinhas(texto.split("\n").map((l) => l.split(/\t|;|,/)));
  }
  const texto = await file.text();
  const res = Papa.parse<string[]>(texto, { skipEmptyLines: true });
  return contatosDeLinhas(res.data);
}

function contarVariaveis(texto: string) {
  return (texto.match(/\{\{\s*\d+\s*\}\}/g) ?? []).length;
}

function corpoDoTemplate(components: ComponenteTemplate[]) {
  const corpo = components.find((c) => c.type === "BODY");
  return corpo?.text ?? "";
}

function formatoDoHeader(components: ComponenteTemplate[]) {
  const header = components.find((c) => c.type === "HEADER");
  const formato = header?.format ?? "";
  return ["IMAGE", "VIDEO", "DOCUMENT"].includes(formato)
    ? (formato.toLowerCase() as "image" | "video" | "document")
    : null;
}

function textoComCampos(texto: string, valores?: string[]) {
  return texto.split(/(\{\{\s*\d+\s*\}\})/g).map((parte, indice) => {
    const numero = parte.match(/^\{\{\s*(\d+)\s*\}\}$/)?.[1];
    if (!numero) return parte;
    const valor = valores?.[Number(numero) - 1]?.trim();
    return (
      <span key={indice} className="rounded-sm bg-primary/15 px-1 font-semibold text-primary">
        {valor || `{{${numero}}}`}
      </span>
    );
  });
}

function DisparosPage() {
  const queryClient = useQueryClient();
  const numeros = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listarNumerosWhatsapp() });
  const templates = useQuery({
    queryKey: ["whatsapp-templates"],
    queryFn: () => listarTemplatesWhatsapp(),
  });
  const campanhas = useQuery({
    queryKey: ["whatsapp-campanhas"],
    queryFn: () => listarCampanhasWhatsapp(),
    refetchInterval: 5000,
  });
  const lembretes = useQuery({
    queryKey: ["whatsapp-lembretes"],
    queryFn: () => listarLembretesWhatsapp(),
  });

  const aprovados = useMemo(
    () => (templates.data ?? []).filter((t) => t.status === "APPROVED"),
    [templates.data],
  );

  /* ----------------------------- Campanha ----------------------------- */
  const [campanhaAberta, setCampanhaAberta] = useState(false);
  const [nome, setNome] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [templateCampanha, setTemplateCampanha] = useState("");
  const [agendamento, setAgendamento] = useState("");
  const [linhas, setLinhas] = useState<LinhaCsv[]>([]);
  const [colunas, setColunas] = useState<string[]>([]);
  const [colunaNome, setColunaNome] = useState("");
  const [colunaTelefone, setColunaTelefone] = useState("");
  const [mapeamento, setMapeamento] = useState<string[]>([]);
  const [mapeamentoHeader, setMapeamentoHeader] = useState<string[]>([]);
  const [linkArquivo, setLinkArquivo] = useState("");
  const inputCsv = useRef<HTMLInputElement>(null);
  const [modoDestino, setModoDestino] = useState<"manual" | "arquivo">("arquivo");
  const [numerosManuais, setNumerosManuais] = useState<string[]>([""]);
  const [destinoArquivo, setDestinoArquivo] = useState<ContatoLista[]>([]);
  const [tipoArquivo, setTipoArquivo] = useState<"txt" | "csv" | null>(null);
  const [destCsvLinhas, setDestCsvLinhas] = useState<LinhaCsv[]>([]);
  const [destCsvColunas, setDestCsvColunas] = useState<string[]>([]);
  const [destCsvColuna, setDestCsvColuna] = useState("");
  const [uploadAberto, setUploadAberto] = useState(false);
  const inputTxt = useRef<HTMLInputElement>(null);
  const inputDestino = useRef<HTMLInputElement>(null);
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [repetir, setRepetir] = useState(false);
  const [repetirDias, setRepetirDias] = useState(10);

  const numeroCampanha = (numeros.data ?? []).find((n) => n.phone_number_id === phoneNumberId);
  const modelosCampanha = aprovados.filter((t) => t.wabaId === numeroCampanha?.waba_id);
  const templateSelecionado = modelosCampanha.find((t) => t.name === templateCampanha);
  const variaveisCampanha = templateSelecionado
    ? contarVariaveis(corpoDoTemplate(templateSelecionado.components))
    : 0;
  const headerCampanha = templateSelecionado
    ? formatoDoHeader(templateSelecionado.components)
    : null;
  const componenteHeader = templateSelecionado?.components.find((c) => c.type === "HEADER");
  const componenteFooter = templateSelecionado?.components.find((c) => c.type === "FOOTER");
  const componenteBotoes = templateSelecionado?.components.find((c) => c.type === "BUTTONS");
  const variaveisHeader = componenteHeader?.format === "TEXT"
    ? contarVariaveis(componenteHeader.text ?? "") : 0;

  const contatosValidos = useMemo(() => {
    const valores = (linha: LinhaCsv | undefined, qtd: number, mapa: string[]) =>
      Array.from({ length: qtd }).map((_, indice) => {
        const coluna = mapa[indice];
        return coluna && linha ? (linha[coluna] ?? "").trim() : "";
      });
    let destinos: { nome: string | null; telefone: string; linha: LinhaCsv | undefined }[] = [];
    if (variaveisCampanha > 0 || variaveisHeader > 0) {
      // Mesma linha da planilha fornece número e campos: sem cruzamento.
      const vistos = new Set<string>();
      for (const l of linhas) {
        const telefone = colunaTelefone ? normalizarTelefone(l[colunaTelefone] ?? "") : "";
        if (!telefone || vistos.has(telefone)) continue;
        vistos.add(telefone);
        destinos.push({ nome: colunaNome ? (l[colunaNome] || null) : null, telefone, linha: l });
      }
    } else {
      let lista: ContatoLista[] = [];
      if (modoDestino === "manual") {
        lista = contatosDeLinhas(numerosManuais.map((n) => [n]));
      } else if (tipoArquivo === "txt") {
        lista = destinoArquivo;
      } else if (tipoArquivo === "csv" && destCsvColuna) {
        const vistos = new Set<string>();
        const colNome = destCsvColunas.find((c) => /nome|name/i.test(c));
        for (const l of destCsvLinhas) {
          const telefone = normalizarTelefone(l[destCsvColuna] ?? "");
          if (!telefone || vistos.has(telefone)) continue;
          vistos.add(telefone);
          lista.push({ nome: colNome ? (l[colNome] || null) : null, telefone });
        }
      }
      destinos = lista.map((c) => ({ ...c, linha: undefined }));
    }
    return destinos.map((d) => ({
      nome: d.nome,
      telefone: d.telefone,
      variaveis: valores(d.linha, variaveisCampanha, mapeamento),
      headerTexto: valores(d.linha, variaveisHeader, mapeamentoHeader),
    }));
  }, [linhas, colunaTelefone, colunaNome, mapeamento, mapeamentoHeader, variaveisCampanha, variaveisHeader, modoDestino, numerosManuais, destinoArquivo, tipoArquivo, destCsvLinhas, destCsvColunas, destCsvColuna]);
  const temCampos = variaveisCampanha > 0 || variaveisHeader > 0;
  const camposSemColuna = Array.from({ length: variaveisCampanha }).some((_, i) => !mapeamento[i]) ||
    Array.from({ length: variaveisHeader }).some((_, i) => !mapeamentoHeader[i]);
  const contatosIncompletos = contatosValidos.filter((c) =>
    [...c.variaveis, ...c.headerTexto].some((valor) => !valor)).length;
  const primeiraLinha = linhas[0];
  const valoresLinha = (qtd: number, mapa: string[]) =>
    Array.from({ length: qtd }).map((_, i) => (mapa[i] && primeiraLinha ? (primeiraLinha[mapa[i]] ?? "").trim() : ""));
  const primeiroContato = contatosValidos[0] ?? (primeiraLinha
    ? {
        nome: null,
        telefone: "primeira linha do arquivo",
        variaveis: valoresLinha(variaveisCampanha, mapeamento),
        headerTexto: valoresLinha(variaveisHeader, mapeamentoHeader),
      }
    : undefined);

  function lerCsv(file: File) {
    Papa.parse<LinhaCsv>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (resultado) => {
        const dados = (resultado.data ?? []).filter(Boolean);
        const campos = resultado.meta.fields ?? [];
        setLinhas(dados);
        setColunas(campos);
        setMapeamento([]);
        setMapeamentoHeader([]);
        setColunaNome(campos.find((c) => /nome|name/i.test(c)) ?? campos[0] ?? "");
        setColunaTelefone(campos.find((c) => /tel|fone|phone|whats|numero|número|celular/i.test(c)) ?? "");
        toast.success(`${dados.length} contato(s) carregado(s).`);
      },
      error: () => toast.error("Não foi possível ler o arquivo CSV."),
    });
  }

  const criarCampanha = useMutation({
    mutationFn: () =>
      criarCampanhaWhatsapp({
        data: {
          nome,
          phoneNumberId,
          templateName: templateCampanha,
          templateLang: templateSelecionado?.language ?? "pt_BR",
          header: headerCampanha && linkArquivo ? { tipo: headerCampanha, link: linkArquivo } : null,
          agendadaPara: agendamento ? new Date(agendamento).toISOString() : null,
          repetirDias: repetir && repetirDias >= 1 ? repetirDias : null,
          contatos: contatosValidos,
        },
      }),
    onSuccess: () => {
      toast.success(agendamento ? "Campanha agendada." : "Campanha iniciada.");
      setCampanhaAberta(false);
      setEtapa(1);
      setRepetir(false);
      setNome("");
      setLinhas([]);
      setColunas([]);
      setAgendamento("");
      setLinkArquivo("");
      setMapeamento([]);
      setMapeamentoHeader([]);
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-campanhas"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const removerCampanha = useMutation({
    mutationFn: (id: string) => excluirCampanhaWhatsapp({ data: { id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["whatsapp-campanhas"] }),
    onError: (erro: Error) => toast.error(erro.message),
  });

  const continuarCampanha = useMutation({
    mutationFn: (id: string) => processarCampanhaAgora({ data: { id } }),
    onSuccess: () => {
      toast.success("Envio retomado.");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-campanhas"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  /* ----------------------------- Lembretes ----------------------------- */
  const [lembreteAberto, setLembreteAberto] = useState(false);
  const [lembreteNome, setLembreteNome] = useState("");
  const [lembreteTelefone, setLembreteTelefone] = useState("");
  const [lembreteNumero, setLembreteNumero] = useState("");
  const [lembreteTemplate, setLembreteTemplate] = useState("");
  const [lembreteVariaveis, setLembreteVariaveis] = useState<string[]>([]);
  const [lembreteArquivo, setLembreteArquivo] = useState("");
  const [lembreteData, setLembreteData] = useState("");
  const [lembreteRecorrencia, setLembreteRecorrencia] = useState<
    "unico" | "diario" | "semanal" | "mensal"
  >("unico");

  const templateLembrete = aprovados.find((t) => t.name === lembreteTemplate);
  const variaveisLembrete = templateLembrete
    ? contarVariaveis(corpoDoTemplate(templateLembrete.components))
    : 0;
  const headerLembrete = templateLembrete ? formatoDoHeader(templateLembrete.components) : null;

  const [lembreteModo, setLembreteModo] = useState<"unico" | "massa">("unico");
  const [lembreteLista, setLembreteLista] = useState<ContatoLista[]>([]);
  const [lembreteListaNome, setLembreteListaNome] = useState("");

  async function carregarListaLembrete(file: File) {
    try {
      const lista = await lerListaContatos(file);
      setLembreteLista(lista);
      setLembreteListaNome(file.name);
      if (lista.length === 0) toast.error("Nenhum número válido encontrado no arquivo.");
      else toast.success(`${lista.length} contato(s) encontrados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    }
  }

  const salvarLembrete = useMutation({
    mutationFn: async () => {
      const comum = {
        phoneNumberId: lembreteNumero,
        templateName: lembreteTemplate,
        templateLang: templateLembrete?.language ?? "pt_BR",
        variaveis: lembreteVariaveis.slice(0, variaveisLembrete),
        header:
          headerLembrete && lembreteArquivo
            ? { tipo: headerLembrete, link: lembreteArquivo }
            : null,
        agendadoPara: lembreteData,
        recorrencia: lembreteRecorrencia,
      };
      if (lembreteModo === "massa") {
        return salvarLembretesEmMassa({ data: { ...comum, contatos: lembreteLista } });
      }
      return salvarLembreteWhatsapp({
        data: {
          ...comum,
          id: null,
          nome: lembreteNome,
          telefone: normalizarTelefone(lembreteTelefone) ?? lembreteTelefone,
        },
      });
    },
    onSuccess: () => {
      toast.success(
        lembreteModo === "massa"
          ? `${lembreteLista.length} lembretes agendados.`
          : "Lembrete agendado.",
      );
      setLembreteRecorrencia("unico");
      setLembreteAberto(false);
      setLembreteNome("");
      setLembreteTelefone("");
      setLembreteVariaveis([]);
      setLembreteArquivo("");
      setLembreteData("");
      setLembreteLista([]);
      setLembreteListaNome("");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-lembretes"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const removerLembrete = useMutation({
    mutationFn: (id: string) => excluirLembreteWhatsapp({ data: { id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["whatsapp-lembretes"] }),
    onError: (erro: Error) => toast.error(erro.message),
  });


  const listaNumeros = numeros.data ?? [];
  const numerosAtivos = listaNumeros.filter((n) => n.status === "conectado");

  const blocoAgendamento = (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>Dia e horário (vazio = enviar agora)</Label>
        <Input type="datetime-local" value={agendamento} onChange={(e) => setAgendamento(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label className="flex items-center gap-2">
          <input type="checkbox" checked={repetir} onChange={(e) => setRepetir(e.target.checked)} />
          Repetir o envio
        </Label>
        {repetir ? (
          <div className="flex items-center gap-2 text-sm">
            A cada
            <Input type="number" min={1} max={365} className="w-20" value={repetirDias}
              onChange={(e) => setRepetirDias(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} />
            dia(s)
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">Disparos</h1>
          <p className="text-sm text-muted-foreground">
            Campanhas em massa e lembretes agendados usando seus modelos aprovados.
          </p>
        </div>

        <Tabs defaultValue="campanhas">
          <TabsList>
            <TabsTrigger value="campanhas">Campanhas</TabsTrigger>
            <TabsTrigger value="lembretes">Lembretes</TabsTrigger>
            <TabsTrigger value="tags">Por tag</TabsTrigger>
          </TabsList>

          <TabsContent value="tags" className="space-y-4 pt-4">
            <EnvioPorTag numeros={listaNumeros} modelos={aprovados} />
          </TabsContent>

          <TabsContent value="campanhas" className="space-y-4 pt-4">
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  setPhoneNumberId(listaNumeros[0]?.phone_number_id ?? "");
                  setCampanhaAberta(true);
                }}
                disabled={listaNumeros.length === 0}
              >
                <Plus className="mr-2 h-4 w-4" />
                Nova campanha
              </Button>
            </div>

            {(campanhas.data ?? []).length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  <Send className="mx-auto mb-2 h-6 w-6" />
                  Nenhuma campanha criada ainda.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {(campanhas.data ?? []).map((campanha) => {
                  const total = campanha.total || 1;
                  const progresso = Math.round(
                    ((campanha.enviados + campanha.falhas) / total) * 100,
                  );
                  return (
                    <Card key={campanha.id}>
                      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                        <div className="min-w-0">
                          <CardTitle className="truncate text-base">{campanha.nome}</CardTitle>
                          <p className="text-xs text-muted-foreground">
                            Modelo {campanha.template_name}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          {campanha.status !== "concluida" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => continuarCampanha.mutate(campanha.id)}
                            >
                              <Play className="h-4 w-4" />
                            </Button>
                          ) : null}
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => removerCampanha.mutate(campanha.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge variant="secondary">{campanha.status}</Badge>
                          {campanha.agendada_para ? (
                            <span className="text-muted-foreground">
                              {new Date(campanha.agendada_para).toLocaleString("pt-BR")}
                            </span>
                          ) : null}
                        </div>
                        <Progress value={progresso} />
                        <p className="text-xs text-muted-foreground">
                          {campanha.enviados} enviados · {campanha.falhas} falhas · {campanha.total}{" "}
                          contatos
                        </p>
                        {campanha.erro ? (
                          <p className="text-xs text-destructive">{campanha.erro}</p>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="lembretes" className="space-y-4 pt-4">
            <div className="flex justify-end">
              <Button
                onClick={() => {
                  setLembreteNumero(listaNumeros[0]?.phone_number_id ?? "");
                  setLembreteAberto(true);
                }}
                disabled={listaNumeros.length === 0}
              >
                <Plus className="mr-2 h-4 w-4" />
                Novo lembrete
              </Button>
            </div>

            {(lembretes.data ?? []).length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  <Bell className="mx-auto mb-2 h-6 w-6" />
                  Nenhum lembrete agendado.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3">
                {(lembretes.data ?? []).map((lembrete) => (
                  <Card key={lembrete.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{lembrete.nome}</p>
                        <p className="text-xs text-muted-foreground">
                          {lembrete.telefone} · modelo {lembrete.template_name} ·{" "}
                          {new Date(lembrete.agendado_para).toLocaleString("pt-BR")}
                          {lembrete.recorrencia && lembrete.recorrencia !== "unico"
                            ? ` · repete ${
                                { diario: "todo dia", semanal: "toda semana", mensal: "todo mês" }[
                                  lembrete.recorrencia as "diario" | "semanal" | "mensal"
                                ] ?? ""
                              }`
                            : ""}
                        </p>
                        {lembrete.erro ? (
                          <p className="text-xs text-destructive">{lembrete.erro}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{lembrete.status}</Badge>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => removerLembrete.mutate(lembrete.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

      </div>

      {/* Nova campanha */}
      <Dialog open={campanhaAberta} onOpenChange={(v) => { setCampanhaAberta(v); if (!v) setEtapa(1); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova campanha</DialogTitle>
            <DialogDescription>Etapa {etapa} de {temCampos ? 2 : 3} · {etapa === 1 ? "Campanha e remetente" : etapa === 2 ? (temCampos ? "Modelo, destino e envio" : "Modelo") : "Destinatários e envio"}</DialogDescription>
          </DialogHeader>

          <div className="flex gap-2">
            {(temCampos ? [1, 2] : [1, 2, 3]).map((n) => (
              <div key={n} className={`h-1.5 flex-1 rounded-full ${n <= etapa ? "bg-primary" : "bg-muted"}`} />
            ))}
          </div>

          <div className="space-y-4">
            {etapa === 1 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Nome da campanha</Label>
                  <Input value={nome} onChange={(e) => setNome(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Número remetente</Label>
                  <Select value={phoneNumberId} onValueChange={(valor) => {
                    setPhoneNumberId(valor);
                    setTemplateCampanha("");
                    setMapeamento([]);
                    setMapeamentoHeader([]);
                    setLinkArquivo("");
                  }}>
                    <SelectTrigger><SelectValue placeholder="Escolha o número" /></SelectTrigger>
                    <SelectContent>
                      {numerosAtivos.map((numero) => (
                        <SelectItem key={numero.phone_number_id} value={numero.phone_number_id}>
                          {numero.display_phone_number ?? numero.phone_number_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {numerosAtivos.length === 0 ? (
                    <p className="text-xs text-destructive">Nenhum número ativo no WhatsApp.</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {etapa === 2 ? (
              <>
                <div className="space-y-1.5">
                  <Label>Modelo</Label>
                  <Select value={templateCampanha} onValueChange={(valor) => {
                    setTemplateCampanha(valor);
                    setMapeamento([]);
                    setMapeamentoHeader([]);
                    setLinkArquivo("");
                  }}>
                    <SelectTrigger><SelectValue placeholder="Escolha um modelo aprovado" /></SelectTrigger>
                    <SelectContent>
                      {modelosCampanha.map((template) => (
                        <SelectItem key={`${template.wabaId}-${template.id}`} value={template.name}>{template.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {modelosCampanha.length === 0 ? (
                    <p className="text-xs text-destructive">Nenhum modelo aprovado para este número. Crie um em Modelos.</p>
                  ) : null}
                </div>

                {templateSelecionado ? (
                  <>
                    <div className="space-y-2">
                      <Label>Mensagem</Label>
                      <div className="rounded-md border bg-muted/40 p-3">
                        <div className="max-w-full space-y-2 rounded-md border bg-background p-4 text-sm shadow-sm">
                          {componenteHeader ? (
                            componenteHeader.format === "TEXT" ? (
                              <p className="whitespace-pre-wrap break-words font-semibold">
                                {textoComCampos(componenteHeader.text ?? "", primeiroContato?.headerTexto)}
                              </p>
                            ) : (
                              <p className="text-xs font-medium text-muted-foreground">
                                {componenteHeader.format === "IMAGE" ? "Imagem" :
                                  componenteHeader.format === "VIDEO" ? "Vídeo" :
                                  componenteHeader.format === "DOCUMENT" ? "Documento" : "Localização"}
                              </p>
                            )
                          ) : null}
                          <p className="whitespace-pre-wrap break-words">
                            {textoComCampos(corpoDoTemplate(templateSelecionado.components), primeiroContato?.variaveis)}
                          </p>
                          {componenteFooter?.text ? <p className="text-xs text-muted-foreground">{componenteFooter.text}</p> : null}
                          {componenteBotoes?.buttons?.map((botao, i) => (
                            <p key={i} className="border-t pt-2 text-center text-xs font-medium text-primary">
                              {botao.text ?? (botao.type === "COPY_CODE" ? "Copiar código" : botao.type)}
                            </p>
                          ))}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {primeiroContato && linhas.length ? `Prévia com os dados de ${primeiroContato.nome || primeiroContato.telefone}` :
                            "Os campos destacados serão preenchidos com as colunas do arquivo."}
                        </p>
                      </div>
                    </div>

                    {headerCampanha ? (
                      <div className="space-y-1.5">
                        <Label>Link do arquivo do título ({headerCampanha})</Label>
                        <Input placeholder="https://..." value={linkArquivo} onChange={(e) => setLinkArquivo(e.target.value)} />
                      </div>
                    ) : null}

                    {variaveisCampanha > 0 || variaveisHeader > 0 ? (
                      <div className="space-y-2">
                        <Label>Arquivo com os dados dos campos (CSV)</Label>
                        <input ref={inputCsv} type="file" accept=".csv,text/csv" className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) lerCsv(file);
                            e.target.value = "";
                          }} />
                        <Button type="button" variant="outline" onClick={() => inputCsv.current?.click()}>
                          <UploadCloud className="mr-2 h-4 w-4" />
                          {linhas.length ? `${linhas.length} linha(s) · trocar arquivo` : "Escolher arquivo"}
                        </Button>
                        {colunas.length > 0 ? (
                          <div className="space-y-2">
                            <Label>Campos dinâmicos · colunas do arquivo</Label>
                            {Array.from({ length: variaveisHeader }).map((_, indice) => (
                              <div key={`header-${indice}`} className="grid gap-2 sm:grid-cols-2 sm:items-center">
                                <Label className="text-xs">Cabeçalho {`{{${indice + 1}}}`}</Label>
                                <Select value={mapeamentoHeader[indice] ?? ""} onValueChange={(valor) => {
                                  const novo = [...mapeamentoHeader]; novo[indice] = valor; setMapeamentoHeader(novo);
                                }}>
                                  <SelectTrigger><SelectValue placeholder="Escolha uma coluna" /></SelectTrigger>
                                  <SelectContent>{colunas.map((coluna) => <SelectItem key={coluna} value={coluna}>{coluna}</SelectItem>)}</SelectContent>
                                </Select>
                              </div>
                            ))}
                            {Array.from({ length: variaveisCampanha }).map((_, indice) => (
                              <div key={indice} className="grid gap-2 sm:grid-cols-2 sm:items-center">
                                <Label className="text-xs">Mensagem {`{{${indice + 1}}}`}</Label>
                                <Select value={mapeamento[indice] ?? ""} onValueChange={(valor) => {
                                  const novo = [...mapeamento]; novo[indice] = valor; setMapeamento(novo);
                                }}>
                                  <SelectTrigger><SelectValue placeholder="Escolha uma coluna" /></SelectTrigger>
                                  <SelectContent>{colunas.map((coluna) => <SelectItem key={coluna} value={coluna}>{coluna}</SelectItem>)}</SelectContent>
                                </Select>
                              </div>
                            ))}
                            <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
                              <Label className="text-xs">Nome (opcional)</Label>
                              <Select value={colunaNome || "__nenhum"} onValueChange={(v) => setColunaNome(v === "__nenhum" ? "" : v)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__nenhum">Nenhuma</SelectItem>
                                  {colunas.map((coluna) => <SelectItem key={coluna} value={coluna}>{coluna}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
                              <Label className="text-xs">Destino (coluna com os números)</Label>
                              <Select value={colunaTelefone} onValueChange={setColunaTelefone}>
                                <SelectTrigger><SelectValue placeholder="Escolha uma coluna" /></SelectTrigger>
                                <SelectContent>{colunas.map((coluna) => <SelectItem key={coluna} value={coluna}>{coluna}</SelectItem>)}</SelectContent>
                              </Select>
                            </div>
                          </div>
                        ) : null}
                        {camposSemColuna ? <p className="text-xs text-destructive">Suba o arquivo e escolha uma coluna para cada campo do modelo.</p> : null}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">Este modelo não tem campos dinâmicos.</p>
                    )}

                    {temCampos && colunaTelefone ? (
                      <>
                        <div className="space-y-1.5">
                          <Label>{contatosValidos.length} contato(s) válido(s)</Label>
                          {contatosValidos.length > 0 ? (
                            <div className="rounded-md border text-sm">
                              {contatosValidos.slice(0, 10).map((c, i) => (
                                <div key={`${c.telefone}-${i}`} className="flex justify-between gap-3 border-b px-3 py-1.5 last:border-b-0">
                                  <span className="truncate">{c.nome || "Sem nome"}</span>
                                  <span className="shrink-0 font-mono text-xs text-muted-foreground">+{c.telefone}</span>
                                </div>
                              ))}
                              {contatosValidos.length > 10 ? (
                                <p className="px-3 py-1.5 text-xs text-muted-foreground">… e mais {contatosValidos.length - 10}</p>
                              ) : null}
                            </div>
                          ) : (
                            <p className="text-xs text-destructive">Nenhum número válido nessa coluna.</p>
                          )}
                          {contatosIncompletos > 0 ? (
                            <p className="text-xs text-destructive">{contatosIncompletos} contato(s) têm campos vazios nas colunas escolhidas.</p>
                          ) : null}
                        </div>
                        {blocoAgendamento}
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            {etapa === 3 ? (
              <>
                {!temCampos ? (
                <div className="space-y-3">
                  <Label>Como deseja informar os destinatários?</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button type="button" variant={modoDestino === "arquivo" ? "default" : "outline"} className="h-auto py-3"
                      onClick={() => { setModoDestino("arquivo"); setUploadAberto(true); }}>
                      <UploadCloud className="mr-2 h-4 w-4" />Subir arquivo (CSV ou TXT)
                    </Button>
                    <Button type="button" variant={modoDestino === "manual" ? "default" : "outline"} className="h-auto py-3"
                      onClick={() => setModoDestino("manual")}>
                      <Plus className="mr-2 h-4 w-4" />Digitar números
                    </Button>
                  </div>

                  {modoDestino === "manual" ? (
                    <div className="space-y-2">
                      {numerosManuais.map((valor, i) => (
                        <div key={i} className="flex gap-2">
                          <Input placeholder="Ex.: 11999999999" value={valor} inputMode="tel"
                            onChange={(e) => { const n = [...numerosManuais]; n[i] = e.target.value; setNumerosManuais(n); }} />
                          {numerosManuais.length > 1 ? (
                            <Button type="button" variant="ghost" size="icon"
                              onClick={() => setNumerosManuais(numerosManuais.filter((_, j) => j !== i))}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      ))}
                      <Button type="button" variant="outline" size="sm" onClick={() => setNumerosManuais([...numerosManuais, ""])}>
                        <Plus className="mr-2 h-4 w-4" />Adicionar número
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-md border p-3 text-sm">
                      {tipoArquivo ? (
                        <p className="text-muted-foreground">
                          Arquivo {tipoArquivo.toUpperCase()} carregado ·{" "}
                          <button type="button" className="font-medium text-primary underline" onClick={() => setUploadAberto(true)}>trocar</button>
                        </p>
                      ) : (
                        <p className="text-muted-foreground">Nenhum arquivo enviado ainda.</p>
                      )}
                      {tipoArquivo === "csv" && destCsvColunas.length > 0 ? (
                        <div className="space-y-1.5">
                          <Label className="text-xs">Coluna com os números</Label>
                          <Select value={destCsvColuna} onValueChange={setDestCsvColuna}>
                            <SelectTrigger><SelectValue placeholder="Escolha a coluna" /></SelectTrigger>
                            <SelectContent>{destCsvColunas.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Destinatários definidos na etapa 2: {contatosValidos.length} contato(s), cada um com os dados da própria linha.
                  </p>
                )}

                <Dialog open={uploadAberto} onOpenChange={setUploadAberto}>
                  <DialogContent className="max-w-3xl">
                    <DialogHeader>
                      <DialogTitle>Subir lista de destinatários</DialogTitle>
                      <DialogDescription>Escolha o tipo de arquivo.</DialogDescription>
                    </DialogHeader>
                    <input ref={inputTxt} type="file" accept=".txt,text/plain" className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        const texto = await file.text();
                        const lista = contatosDeLinhas(texto.split(/\r?\n/).map((l) => [l]));
                        setDestinoArquivo(lista);
                        setTipoArquivo("txt");
                        setUploadAberto(false);
                        toast.success(`${lista.length} número(s) carregado(s).`);
                      }} />
                    <input ref={inputDestino} type="file" accept=".csv,text/csv" className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        Papa.parse<LinhaCsv>(file, {
                          header: true,
                          skipEmptyLines: true,
                          complete: (r) => {
                            const campos = r.meta.fields ?? [];
                            setDestCsvLinhas((r.data ?? []).filter(Boolean));
                            setDestCsvColunas(campos);
                            setDestCsvColuna(campos.find((c) => /tel|fone|phone|whats|numero|número/i.test(c)) ?? "");
                            setTipoArquivo("csv");
                            setUploadAberto(false);
                            toast.success(`${r.data.length} linha(s) carregada(s). Escolha a coluna dos números.`);
                          },
                          error: () => toast.error("Não foi possível ler o CSV."),
                        });
                      }} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      {([
                        ["txt", "Arquivo TXT", "Um número por linha", "11999999999\n21988887777\n31977776666\n41966665555\n51955554444\n61944443333", inputTxt],
                        ["csv", "Arquivo CSV", "Planilha com colunas; você escolhe a coluna dos números", "nome,telefone,cidade\nMaria,11999999999,SP\nJoão,21988887777,RJ\nAna,31977776666,BH\nPedro,41966665555,PR", inputDestino],
                      ] as const).map(([id, titulo, desc, exemplo, ref]) => (
                        <button key={id} type="button" onClick={() => ref.current?.click()}
                          className="group relative h-64 overflow-hidden rounded-xl border-2 border-dashed border-border text-left transition-colors hover:border-primary">
                          <pre className="pointer-events-none absolute inset-0 select-none p-4 font-mono text-sm leading-6 text-muted-foreground opacity-25">{exemplo}</pre>
                          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-transparent" />
                          <div className="absolute inset-x-0 bottom-0 space-y-1 p-4">
                            <UploadCloud className="h-6 w-6 text-primary" />
                            <p className="font-semibold">{titulo}</p>
                            <p className="text-xs text-muted-foreground">{desc}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </DialogContent>
                </Dialog>

                <div className="space-y-1.5">
                  <Label>{contatosValidos.length} contato(s) válido(s)</Label>
                  {contatosValidos.length > 0 ? (
                    <div className="max-h-48 overflow-y-auto rounded-md border text-sm">
                      {contatosValidos.slice(0, 500).map((c, i) => (
                        <div key={`${c.telefone}-${i}`} className="flex justify-between gap-3 border-b px-3 py-1.5 last:border-b-0">
                          <span className="truncate">{c.nome || "Sem nome"}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">+{c.telefone}</span>
                        </div>
                      ))}
                      {contatosValidos.length > 500 ? (
                        <p className="px-3 py-1.5 text-xs text-muted-foreground">… e mais {contatosValidos.length - 500}</p>
                      ) : null}
                    </div>
                  ) : null}
                  {contatosIncompletos > 0 ? (
                    <p className="text-xs text-destructive">{contatosIncompletos} contato(s) têm campos vazios nas colunas escolhidas. Corrija o arquivo antes de enviar.</p>
                  ) : null}
                </div>

                {blocoAgendamento}
              </>
            ) : null}
          </div>

          <DialogFooter>
            {etapa > 1 ? (
              <Button variant="outline" onClick={() => setEtapa((etapa - 1) as 1 | 2)}>Voltar</Button>
            ) : (
              <Button variant="outline" onClick={() => setCampanhaAberta(false)}>Cancelar</Button>
            )}
            {etapa === 1 ? (
              <Button disabled={!phoneNumberId || nome.trim().length < 2} onClick={() => setEtapa(2)}>Próximo</Button>
            ) : etapa === 2 && !temCampos ? (
              <Button
                disabled={!templateSelecionado || Boolean(headerCampanha && !linkArquivo.trim())}
                onClick={() => setEtapa(3)}
              >Próximo</Button>
            ) : (
              <Button
                onClick={() => criarCampanha.mutate()}
                disabled={criarCampanha.isPending || contatosValidos.length === 0 || contatosIncompletos > 0 ||
                  (etapa === 2 && (camposSemColuna || !colunaTelefone || Boolean(headerCampanha && !linkArquivo.trim())))}
              >
                {criarCampanha.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {agendamento ? "Agendar campanha" : "Disparar agora"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Novo lembrete */}
      <Dialog open={lembreteAberto} onOpenChange={setLembreteAberto}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo lembrete</DialogTitle>
            <DialogDescription>
              Escolha o modelo para liberar os campos da mensagem e marque a data do envio.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Tabs value={lembreteModo} onValueChange={(v) => setLembreteModo(v as "unico" | "massa")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="unico">Um contato</TabsTrigger>
                <TabsTrigger value="massa">Envio em massa</TabsTrigger>
              </TabsList>
            </Tabs>
            {lembreteModo === "massa" ? (
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm hover:bg-muted/40">
                <UploadCloud className="h-6 w-6 text-muted-foreground" />
                <span className="font-medium">
                  {lembreteListaNome
                    ? `${lembreteListaNome} · ${lembreteLista.length} contato(s)`
                    : "Subir lista (.csv ou .docx)"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Uma pessoa por linha com nome (opcional) e número.
                </span>
                <input
                  type="file"
                  accept=".csv,.docx,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void carregarListaLembrete(f);
                    e.target.value = "";
                  }}
                />
              </label>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              {lembreteModo === "unico" ? (
                <>
                  <div className="space-y-1.5">
                    <Label>Nome</Label>
                    <Input value={lembreteNome} onChange={(e) => setLembreteNome(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Número</Label>
                    <Input
                      value={lembreteTelefone}
                      placeholder="(11) 99999-9999"
                      onChange={(e) => setLembreteTelefone(e.target.value)}
                    />
                  </div>
                </>
              ) : null}
              <div className="space-y-1.5">
                <Label>Enviar pelo número</Label>
                <Select value={lembreteNumero} onValueChange={setLembreteNumero}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {listaNumeros.map((numero) => (
                      <SelectItem key={numero.phone_number_id} value={numero.phone_number_id}>
                        {numero.display_phone_number ?? numero.phone_number_id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Frequência</Label>
                <Select
                  value={lembreteRecorrencia}
                  onValueChange={(v) => setLembreteRecorrencia(v as typeof lembreteRecorrencia)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unico">Uma vez (data fixa)</SelectItem>
                    <SelectItem value="diario">Todo dia</SelectItem>
                    <SelectItem value="semanal">Toda semana</SelectItem>
                    <SelectItem value="mensal">Todo mês</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{lembreteRecorrencia === "unico" ? "Data e hora" : "Primeiro envio"}</Label>
                <Input
                  type="datetime-local"
                  value={lembreteData}
                  onChange={(e) => setLembreteData(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Modelo</Label>
              <Select
                value={lembreteTemplate}
                onValueChange={(valor) => {
                  setLembreteTemplate(valor);
                  setLembreteVariaveis([]);
                  setLembreteArquivo("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Escolha um modelo aprovado" />
                </SelectTrigger>
                <SelectContent>
                  {aprovados.map((template) => (
                    <SelectItem key={`${template.wabaId}-${template.id}`} value={template.name}>
                      {template.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {templateLembrete ? (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <p className="whitespace-pre-wrap text-sm">
                  {corpoDoTemplate(templateLembrete.components)}
                </p>
                {Array.from({ length: variaveisLembrete }).map((_, indice) => (
                  <Input
                    key={indice}
                    placeholder={`Valor para {{${indice + 1}}}`}
                    value={lembreteVariaveis[indice] ?? ""}
                    onChange={(e) => {
                      const novo = [...lembreteVariaveis];
                      novo[indice] = e.target.value;
                      setLembreteVariaveis(novo);
                    }}
                  />
                ))}
                {headerLembrete ? (
                  <Input
                    placeholder={`Link do arquivo (${headerLembrete})`}
                    value={lembreteArquivo}
                    onChange={(e) => setLembreteArquivo(e.target.value)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setLembreteAberto(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => salvarLembrete.mutate()}
              disabled={
                salvarLembrete.isPending ||
                !lembreteTemplate ||
                !lembreteData ||
                (lembreteModo === "massa"
                  ? lembreteLista.length === 0
                  : lembreteNome.trim().length < 2 || !lembreteTelefone)
              }
            >
              {salvarLembrete.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {lembreteModo === "massa" && lembreteLista.length > 0
                ? `Agendar ${lembreteLista.length} lembretes`
                : "Agendar lembrete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
