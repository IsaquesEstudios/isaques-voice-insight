import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { WhatsappNavegacao, RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, AlertTriangle, Store, CheckCircle2, ChevronRight, Hash, Loader2, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ativarNumeroWhatsapp,
  alterarPinWhatsapp,
  conectarWhatsapp,
  confirmarCodigoWhatsapp,
  desativarPinWhatsapp,
  diagnosticarEnvioWhatsapp,
  listarNumerosWhatsapp,
  obterConfigWhatsapp,
  removerNumeroWhatsapp,
  reenviarCodigoWhatsapp,
  salvarNomeNumeroWhatsapp,
} from "@/lib/whatsapp.functions";
import { PerfilWhatsappDialog } from "@/components/whatsapp/perfil-whatsapp-dialog";
import { bindWhatsappNumberAgent, listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";
import { ContaExtraButton } from "@/components/conta-extra-button";
import { consultarLimitesContas } from "@/lib/contas-extras.functions";

export const Route = createFileRoute("/_authenticated/whatsapp-numeros")({
  head: () => ({
    meta: [
      { title: "Números de WhatsApp — Omniasyn" },
      {
        name: "description",
        content:
          "Conecte a conta WhatsApp Business da sua empresa e gerencie os números vinculados ao painel.",
      },
      { property: "og:title", content: "Números de WhatsApp — Omniasyn" },
      {
        property: "og:description",
        content: "Conecte e gerencie os números de WhatsApp da sua conta.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WhatsappNumerosPage,
});

declare global {
  interface Window {
    FB?: {
      init: (options: Record<string, unknown>) => void;
      login: (
        cb: (response: { authResponse?: { code?: string } }) => void,
        options: Record<string, unknown>
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

function carregarSdkMeta(appId: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.FB) {
      resolve();
      return;
    }
    const existente = document.getElementById("facebook-jssdk");
    if (!existente) {
      const script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.async = true;
      script.crossOrigin = "anonymous";
      script.onerror = () => reject(new Error("Falha ao carregar o Meta."));
      document.body.appendChild(script);
    }
    window.fbAsyncInit = () => {
      window.FB?.init({ appId, cookie: true, xfbml: false, version: "v26.0" });
      resolve();
    };
    setTimeout(() => (window.FB ? resolve() : reject(new Error("Tempo esgotado."))), 15000);
  });
}

type NumeroLinha = {
  status?: string | null;
  verification_status?: string | null;
  whatsapp_ai_agent_id?: string | null;
};

function etapasDe(n: NumeroLinha) {
  const conectado = n.status === "conectado";
  const verificado = conectado || n.verification_status === "VERIFIED";
  return [
    { titulo: "Conectado à Meta", feito: true },
    { titulo: "Propriedade verificada", feito: verificado },
    { titulo: "Configuração finalizada", feito: conectado },
    { titulo: "Assistente de IA", feito: Boolean(n.whatsapp_ai_agent_id) },
  ];
}

function StatusNumero({ n }: { n: NumeroLinha }) {
  if (n.status === "conectado") {
    return n.whatsapp_ai_agent_id ? (
      <Badge className="border-transparent bg-success text-success-foreground hover:bg-success"><CheckCircle2 className="mr-1 h-3 w-3" />Conectado</Badge>
    ) : (
      <Badge title="Existem conexões pendentes." className="cursor-help border-transparent bg-warning text-warning-foreground hover:bg-warning"><AlertCircle className="mr-1 h-3 w-3" />Conectado</Badge>
    );
  }
  return <Badge variant="secondary">{n.status === "offline" ? "Offline" : "Pendente"}</Badge>;
}

function WhatsappNumerosPage() {
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [perfilNumero, setPerfilNumero] = useState<{ id: string; titulo: string } | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const carregarConfig = useServerFn(obterConfigWhatsapp);
  const limitesFn = useServerFn(consultarLimitesContas);
  const limites = useQuery({ queryKey: ["contas-limites"], queryFn: () => limitesFn(), staleTime: 30_000 });
  const carregarNumeros = useServerFn(listarNumerosWhatsapp);
  const conectar = useServerFn(conectarWhatsapp);
  const remover = useServerFn(removerNumeroWhatsapp);
  const enviarCodigo = useServerFn(reenviarCodigoWhatsapp);
  const confirmarCodigo = useServerFn(confirmarCodigoWhatsapp);
  const carregarAssistentes = useServerFn(listWhatsappAiAgents);
  const vincularAssistente = useServerFn(bindWhatsappNumberAgent);
  const salvarNome = useServerFn(salvarNomeNumeroWhatsapp);
  const [nomeNovo, setNomeNovo] = useState("");
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [edicaoNome, setEdicaoNome] = useState<{ id: string; nome: string } | null>(null);
  const [excluindo, setExcluindo] = useState<{ id: string; nome: string } | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [verificando, setVerificando] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const sessaoRef = useRef<{ wabaId?: string; phoneNumberId?: string }>({});
  const [diagnostico, setDiagnostico] = useState<string | null>(null);
  const desativarPin = useServerFn(desativarPinWhatsapp);
  const finalizar = useServerFn(ativarNumeroWhatsapp);
  const [pinNumero, setPinNumero] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [esqueciPin, setEsqueciPin] = useState(false);
  const alterarPin = useServerFn(alterarPinWhatsapp);
  const [trocaPin, setTrocaPin] = useState<string | null>(null);
  const [novoPin, setNovoPin] = useState("");
  const [criarPin, setCriarPin] = useState<string | null>(null);
  const [bloqueadoAte, setBloqueadoAte] = useState<Record<string, number>>({});
  const diagnosticar = useServerFn(diagnosticarEnvioWhatsapp);
  const [verifEnvio, setVerifEnvio] = useState<string | null>(null);
  const verifEnvioMutation = useMutation({
    mutationFn: (phoneNumberId: string) => diagnosticar({ data: { phoneNumberId } }),
  });

  const config = useQuery({
    queryKey: ["whatsapp-config"],
    queryFn: () => carregarConfig(),
    staleTime: Infinity,
  });

  const numeros = useQuery({
    queryKey: ["whatsapp-numeros"],
    queryFn: () => carregarNumeros(),
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const assistentes = useQuery({
    queryKey: ["whatsapp-ai-agents"],
    queryFn: () => carregarAssistentes(),
  });

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== "https://www.facebook.com") return;
      try {
        const dados = JSON.parse(event.data as string) as {
          type?: string;
          event?: string;
          data?: {
            waba_id?: string;
            phone_number_id?: string;
            current_step?: string;
          };
        };
        if (dados.type !== "WA_EMBEDDED_SIGNUP") return;

        if (
          (dados.event === "FINISH" ||
            dados.event === "FINISH_ONLY_WABA" ||
            dados.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") &&
          dados.data
        ) {
          sessaoRef.current = {
            wabaId: dados.data.waba_id,
            phoneNumberId: dados.data.phone_number_id,
          };
          setDiagnostico(null);
          return;
        }

        if (dados.event === "CANCEL") {
          const etapa = dados.data?.current_step;
          setDiagnostico(
            etapa
              ? `A Meta interrompeu a conexão na etapa ${etapa}.`
              : "A Meta interrompeu a conexão antes de liberar os ativos."
          );
        }
      } catch {
        /* mensagens não relacionadas */
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const conectarMutation = useMutation({
    mutationFn: (input: {
      code: string;
      wabaId?: string | null;
      phoneNumberId?: string | null;
      nome?: string;
    }) => conectar({ data: input }),
    onSuccess: (r: { total: number; aviso: string | null }) => {
      if (r.aviso) {
        setDiagnostico(r.aviso);
        toast.warning(r.aviso);
      } else {
        setDiagnostico(null);
        toast.success("WhatsApp conectado com sucesso.");
      }
      setCadastroAberto(false);
      setNomeNovo("");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const removerMutation = useMutation({
    mutationFn: (id: string) => remover({ data: { id } }),
    onSuccess: (r) => {
      toast.success("Número e todas as configurações removidos.");
      if (r?.aviso) toast.warning(r.aviso);
      setExcluindo(null);
      queryClient.invalidateQueries();
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const enviarCodigoMutation = useMutation({
    mutationFn: (input: { phoneNumberId: string; metodo: "SMS" | "VOICE" }) =>
      enviarCodigo({ data: input }),
    onSuccess: (_r, input) => {
      toast.success(
        input.metodo === "SMS"
          ? "Código enviado por SMS."
          : "Você vai receber uma ligação com o código."
      );
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const confirmarCodigoMutation = useMutation({
    mutationFn: (input: { phoneNumberId: string; codigo: string }) =>
      confirmarCodigo({ data: input }),
    onSuccess: (_r, input) => {
      toast.success("Código confirmado. Agora crie o PIN de 6 dígitos para conectar.");
      setVerificando(null);
      setCodigo("");
      setNovoPin("");
      setCriarPin(input.phoneNumberId);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const vincularMutation = useMutation({
    mutationFn: (input: { numberId: string; agentId: string | null }) =>
      vincularAssistente({ data: input }),
    onSuccess: () => {
      toast.success("Atendimento por IA atualizado.");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const nomeMutation = useMutation({
    mutationFn: (dados: { id: string; nome: string }) => salvarNome({ data: dados }),
    onSuccess: () => {
      setEdicaoNome(null);
      toast.success("Nome do número atualizado.");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const finalizarMutation = useMutation({
    mutationFn: (input: { phoneNumberId: string; pin?: string }) => finalizar({ data: input }),
    onSuccess: (r, input) => {
      if (r.bloqueado) {
        setBloqueadoAte((b) => ({ ...b, [input.phoneNumberId]: Date.now() + 60 * 60_000 }));
        setCriarPin(null);
        toast.error("A Meta pausou as tentativas deste número por excesso de pedidos. Aguarde cerca de 1 hora e tente uma única vez.");
        return;
      }
      if (r.precisaPin) {
        setCriarPin(null);
        if (r.pinIncorreto) toast.error("PIN incorreto. Confira e tente de novo.");
        setPinNumero(input.phoneNumberId);
        return;
      }
      setPinNumero(null);
      setPin("");
      setCriarPin(null);
      setNovoPin("");
      toast.success(input.pin ? "Configuração concluída. Guarde o PIN que você criou." : "Configuração concluída. Número conectado.");
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const trocaPinMutation = useMutation({
    mutationFn: (input: { phoneNumberId: string; pin: string }) => alterarPin({ data: input }),
    onSuccess: () => {
      setTrocaPin(null);
      setNovoPin("");
      toast.success("PIN salvo na Meta. Guarde esse número.");
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  const desativarPinMutation = useMutation({
    mutationFn: (input: { phoneNumberId: string }) => desativarPin({ data: input }),
    onSuccess: (_r, input) => {
      setPinNumero(null);
      setPin("");
      setEsqueciPin(false);
      toast.success("PIN desativado na Meta. Concluindo a configuração...");
      finalizarMutation.mutate({ phoneNumberId: input.phoneNumberId });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });

  async function iniciarConexao() {
    const dados = config.data;
    if (!dados?.appId || !dados.configId || !dados.configurado) {
      toast.error(
        "A integração com a Meta ainda não está configurada. Verifique as credenciais do aplicativo."
      );
      return;
    }
    setAbrindo(true);
    setDiagnostico(null);
    try {
      await carregarSdkMeta(dados.appId);
      sessaoRef.current = {};
      window.FB?.login(
        (response) => {
          const code = response?.authResponse?.code;
          if (!code) {
            toast.error(
              "A Meta não autorizou a conexão. Confira o aviso exibido na janela de cadastro."
            );
            return;
          }
          conectarMutation.mutate({
            code,
            wabaId: sessaoRef.current.wabaId ?? null,
            phoneNumberId: sessaoRef.current.phoneNumberId ?? null,
            nome: nomeNovo,
          });
        },
        {
          config_id: dados.configId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            setup: {},
            featureType: "whatsapp_business_app_onboarding",
            sessionInfoVersion: "3",
          },
        }
      );
    } catch {
      toast.error("Não conseguimos abrir a janela do Meta. Tente novamente.");
    } finally {
      setAbrindo(false);
    }
  }

  const lista = numeros.data ?? [];
  const atual = selecionado ? lista.find((n) => n.id === selecionado) ?? null : null;
  const ocupado = abrindo || conectarMutation.isPending;

  const verificacaoAtual = verificando
    ? lista.find((n) => n.phone_number_id === verificando)
    : null;

  return (
    <DashboardShell>
      <div className="flex w-full min-w-0 flex-col gap-6">
        <RedesSociaisFaixa navegacao={<WhatsappNavegacao />}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 sm:flex sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Números de WhatsApp
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Em um único passo você conecta a conta comercial, cadastra e verifica o
              número — tudo pela janela oficial da Meta.
            </p>
          </div>
          <div className="shrink-0">
            {lista.length >= (limites.data?.whatsapp ?? 1) ? <ContaExtraButton canal="whatsapp" onContratada={() => setCadastroAberto(true)}>Conectar WhatsApp (+R$ 50/mês)</ContaExtraButton> : <Button onClick={() => setCadastroAberto(true)} disabled={ocupado || limites.isPending || numeros.isPending}>
              {ocupado ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-2 h-4 w-4" />
              )}
              Conectar WhatsApp
            </Button>}
          </div>
        </div>
        </RedesSociaisFaixa>
        <Alert className="border-primary text-primary [&>svg]:text-primary">
          <ShieldCheck className="h-4 w-4" />
          <AlertDescription className="text-primary">
            Ao clicar em “Conectar WhatsApp”, a janela da Meta guia você pela conexão da
            conta comercial e pelo cadastro do número com verificação por SMS ou ligação.
            O faturamento continua direto com a Meta, na sua conta.
          </AlertDescription>
        </Alert>

        {diagnostico ? (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{diagnostico}</AlertDescription>
          </Alert>
        ) : null}

        {numeros.isLoading ? (
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando números...
            </CardContent>
          </Card>
        ) : lista.length === 0 ? (
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Hash className="h-6 w-6" />
              </div>
              <div>
                <p className="text-base font-semibold text-foreground">
                  Nenhum número conectado ainda
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Clique em “Conectar WhatsApp” para conectar a conta e cadastrar o
                  primeiro número da sua empresa em um único passo.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Número</TableHead>
                  <TableHead>Conta comercial</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Atendente de IA</TableHead>
                  <TableHead>Configuração</TableHead>
                  <TableHead className="w-12"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.map((n) => {
                  const titulo = n.nome?.trim() || n.display_phone_number || n.phone_number_id;
                  const feitos = etapasDe(n).filter((e) => e.feito).length;
                  const agente = (assistentes.data ?? []).find((a) => a.id === n.whatsapp_ai_agent_id);
                  return (
                    <TableRow key={n.id} className="cursor-pointer" onClick={() => setSelecionado(n.id)}>
                      <TableCell>
                        <p className="font-medium text-foreground">{titulo}</p>
                        {n.nome ? <p className="text-xs text-muted-foreground">{n.display_phone_number ?? n.phone_number_id}</p> : null}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{n.verified_name ?? "Conta comercial"}</TableCell>
                      <TableCell><StatusNumero n={n} /></TableCell>
                      <TableCell className={agente ? "text-foreground" : "text-warning"}>{agente?.name ?? "Sem atendente"}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex gap-1">
                            {[0, 1, 2, 3].map((i) => (
                              <span key={i} className={`h-4 w-1.5 rounded-sm ${i < feitos ? "bg-success" : "bg-muted"}`} />
                            ))}
                          </div>
                          <span className="text-xs text-muted-foreground">{feitos}/4</span>
                        </div>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Mais opções" title="Mais opções"><MoreHorizontal className="h-4 w-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setSelecionado(n.id)}>Ver detalhes</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setEdicaoNome({ id: n.id, nome: n.nome ?? "" })}><Pencil className="mr-2 h-4 w-4" />Editar nome</DropdownMenuItem>
                            {n.status === "conectado" ? (
                              <>
                                <DropdownMenuItem onClick={() => setPerfilNumero({ id: n.id, titulo })}><Store className="mr-2 h-4 w-4" />Perfil do WhatsApp</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setTrocaPin(n.phone_number_id); setNovoPin(""); }}><ShieldCheck className="mr-2 h-4 w-4" />Criar ou trocar PIN</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => { setVerifEnvio(n.phone_number_id); verifEnvioMutation.mutate(n.phone_number_id); }}><ShieldCheck className="mr-2 h-4 w-4" />Verificar envio</DropdownMenuItem>
                              </>
                            ) : null}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive" onClick={() => setExcluindo({ id: n.id, nome: titulo })}><Trash2 className="mr-2 h-4 w-4" />Excluir número</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Sheet open={Boolean(atual)} onOpenChange={(aberto) => { if (!aberto) setSelecionado(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {atual ? (() => {
            const n = atual;
            const titulo = n.nome?.trim() || n.display_phone_number || n.phone_number_id;
            const etapas = etapasDe(n);
            const proximo = etapas.findIndex((e) => !e.feito);
            return (
              <div className="flex flex-col gap-6">
                <SheetHeader>
                  <SheetTitle>{titulo}</SheetTitle>
                  <SheetDescription>{n.display_phone_number ?? n.phone_number_id} · {n.verified_name ?? "Conta comercial"}</SheetDescription>
                  <div><StatusNumero n={n} /></div>
                </SheetHeader>

                {n.status === "conectado" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setPerfilNumero({ id: n.id, titulo })}><Store className="mr-2 h-4 w-4" />Perfil do WhatsApp</Button>
                    <Button variant="outline" size="sm" onClick={() => { setTrocaPin(n.phone_number_id); setNovoPin(""); }}><ShieldCheck className="mr-2 h-4 w-4" />PIN</Button>
                    <Button variant="outline" size="sm" onClick={() => { setVerifEnvio(n.phone_number_id); verifEnvioMutation.mutate(n.phone_number_id); }}><ShieldCheck className="mr-2 h-4 w-4" />Verificar envio</Button>
                  </div>
                ) : null}

                <section className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Conexões com o seu agente</p>
                  <ol className="grid gap-2">
                    {etapas.map((e, i) => {
                      const verificar = () => { setVerificando(n.phone_number_id); setCodigo(""); };
                      // Cada passo leva ao lugar onde ele é configurado.
                      const acao = i === 1 && !e.feito ? verificar
                        : i === 2 && !e.feito ? (n.verification_status === "VERIFIED" ? () => { setCriarPin(n.phone_number_id); setNovoPin(""); } : verificar)
                        : i === 3 ? () => { if ((assistentes.data ?? []).length === 0) navigate({ to: "/assistentes" }); else document.getElementById("vincular-ia")?.focus(); }
                        : null;
                      const conteudo = (
                        <>
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${e.feito ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground"}`}>
                            {e.feito ? <CheckCircle2 className="h-3 w-3" /> : i + 1}
                          </span>
                          <span>{e.titulo}{!e.feito && i === proximo ? " · próximo passo" : ""}</span>
                        </>
                      );
                      return (
                        <li key={e.titulo} className={`rounded-md border text-xs ${e.feito ? "border-success/60 bg-success/10 text-foreground" : "border-warning/70 bg-warning/10 text-warning"}`}>
                          {acao ? (
                            <button type="button" onClick={acao} title={`Configurar: ${e.titulo}`} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:underline">{conteudo}<ChevronRight className="ml-auto h-3 w-3 shrink-0" aria-hidden="true" /></button>
                          ) : (
                            <div className="flex items-center gap-2 px-3 py-2">{conteudo}</div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </section>

                {n.status !== "conectado" && n.verification_status !== "VERIFIED" ? (
                  <Alert>
                    <AlertDescription className="flex flex-col gap-3">
                      <span>Passo 2: confirme que o número é seu com um código por SMS ou ligação.</span>
                      <Button size="sm" className="w-fit" onClick={() => { setVerificando(n.phone_number_id); setCodigo(""); }}>Verificar número</Button>
                    </AlertDescription>
                  </Alert>
                ) : null}
                {n.status !== "conectado" && n.verification_status === "VERIFIED" ? (
                  <Alert>
                    <AlertDescription className="flex flex-col gap-3">
                      <span>
                        {(bloqueadoAte[n.phone_number_id] ?? 0) > Date.now()
                          ? `A Meta pausou as tentativas deste número. Tente de novo depois das ${new Date(bloqueadoAte[n.phone_number_id]).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`
                          : "Passo 3: número verificado. Crie um PIN de 6 dígitos para concluir a configuração."}
                      </span>
                      <Button size="sm" className="w-fit" disabled={finalizarMutation.isPending || (bloqueadoAte[n.phone_number_id] ?? 0) > Date.now()} onClick={() => { setCriarPin(n.phone_number_id); setNovoPin(""); }}>
                        {finalizarMutation.isPending && finalizarMutation.variables?.phoneNumberId === n.phone_number_id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                        Criar PIN e finalizar
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                <section className="space-y-1.5">
                  <Label htmlFor="vincular-ia" className={n.whatsapp_ai_agent_id ? "text-success" : "text-warning"}>Vincular assistente de IA</Label>
                  <Select
                    value={n.whatsapp_ai_agent_id ?? "sem-ia"}
                    onValueChange={(value) => vincularMutation.mutate({ numberId: n.id, agentId: value === "sem-ia" ? null : value })}
                    disabled={vincularMutation.isPending}
                  >
                    <SelectTrigger id="vincular-ia" className={n.whatsapp_ai_agent_id ? "border-success text-success" : "border-warning text-warning"}><SelectValue placeholder="Selecionar assistente" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sem-ia">Sem atendimento por IA</SelectItem>
                      {(assistentes.data ?? []).map((agent) => (
                        <SelectItem key={agent.id} value={agent.id}>{agent.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(assistentes.data ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">Crie um assistente na página Assistente de IA para ativar respostas automáticas.</p>
                  ) : null}
                </section>

                <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                  <Button variant="outline" size="sm" onClick={() => setEdicaoNome({ id: n.id, nome: n.nome ?? "" })}><Pencil className="mr-2 h-4 w-4" />Editar nome</Button>
                  <Button variant="destructive" size="sm" disabled={removerMutation.isPending} onClick={() => setExcluindo({ id: n.id, nome: titulo })}><Trash2 className="mr-2 h-4 w-4" />Excluir número</Button>
                </div>
              </div>
            );
          })() : null}
        </SheetContent>
      </Sheet>

      <PerfilWhatsappDialog numero={perfilNumero} onClose={() => setPerfilNumero(null)} />
      <Dialog open={Boolean(verifEnvio)} onOpenChange={(aberto) => { if (!aberto) setVerifEnvio(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verificação de envio</DialogTitle>
            <DialogDescription>Consulta feita agora na Meta para este número.</DialogDescription>
          </DialogHeader>
          <div role="status" className="space-y-3">
            {verifEnvioMutation.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Consultando a Meta...</p>
            ) : (
              (verifEnvioMutation.data?.itens ?? []).map((i) => (
                <div key={i.titulo} className="space-y-1">
                  <p className={`text-sm font-medium ${i.ok ? "text-success" : "text-warning"}`}>{i.ok ? "OK" : "Atenção"} · {i.titulo}</p>
                  <p className="text-sm text-muted-foreground">{i.detalhe}</p>
                </div>
              ))
            )}
            {verifEnvioMutation.error ? <p className="text-sm text-destructive">{verifEnvioMutation.error.message}</p> : null}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(excluindo)} onOpenChange={(aberto) => { if (!aberto && !removerMutation.isPending) setExcluindo(null); }}>
        <DialogContent onEscapeKeyDown={(event) => { if (removerMutation.isPending) event.preventDefault(); }} onPointerDownOutside={(event) => { if (removerMutation.isPending) event.preventDefault(); }}>
          <DialogHeader>
            <DialogTitle>Excluir número de WhatsApp?</DialogTitle>
            <DialogDescription>O número {excluindo?.nome} será desconectado da Meta e todas as conversas, mensagens e dados vinculados a ele serão apagados. Esta ação não pode ser desfeita.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={removerMutation.isPending} onClick={() => setExcluindo(null)}>Cancelar</Button>
            <Button variant="destructive" disabled={removerMutation.isPending} onClick={() => { if (excluindo) removerMutation.mutate(excluindo.id); }}>
              {removerMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}Excluir número
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cadastroAberto} onOpenChange={setCadastroAberto}>
        <DialogContent>
          <DialogHeader><DialogTitle>Conectar WhatsApp</DialogTitle><DialogDescription>Nome do número (opcional)</DialogDescription></DialogHeader>
          <Label htmlFor="nome-novo-numero">Nome</Label>
          <Input id="nome-novo-numero" maxLength={100} value={nomeNovo} onChange={(e) => setNomeNovo(e.target.value)} placeholder="Ex.: Atendimento" />
          <DialogFooter><Button onClick={iniciarConexao} disabled={ocupado}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Continuar com a Meta</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(edicaoNome)} onOpenChange={(aberto) => { if (!aberto) setEdicaoNome(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nome do número</DialogTitle><DialogDescription>Opcional</DialogDescription></DialogHeader>
          <Label htmlFor="editar-nome-numero">Nome</Label>
          <Input id="editar-nome-numero" maxLength={100} value={edicaoNome?.nome ?? ""} onChange={(e) => setEdicaoNome((atual) => atual ? { ...atual, nome: e.target.value } : null)} />
          <DialogFooter><Button disabled={nomeMutation.isPending} onClick={() => { if (edicaoNome) nomeMutation.mutate(edicaoNome); }}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(pinNumero)} onOpenChange={(aberto) => { if (!aberto && !finalizarMutation.isPending) { setPinNumero(null); setPin(""); setEsqueciPin(false); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{esqueciPin ? "Redefinir PIN na Meta" : "PIN de confirmação em duas etapas"}</DialogTitle>
            <DialogDescription>
              {esqueciPin ? "Só a Meta consegue apagar um PIN esquecido. Siga os passos abaixo e depois volte aqui." : "Este número já tem um PIN de 6 dígitos na Meta. Digite-o para concluir a configuração."}
            </DialogDescription>
          </DialogHeader>
          {esqueciPin ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              <li>Abra o Gerenciador do WhatsApp da Meta (botão abaixo).</li>
              <li>Clique em <strong>Números de telefone</strong> e escolha este número.</li>
              <li>Abra <strong>Confirmação em duas etapas</strong> e desative ou troque o PIN.</li>
              <li>Se a Meta não deixar, clique em <strong>Fale conosco</strong> e peça a redefinição.</li>
              <li>Volte aqui e clique em <strong>Finalizar configuração</strong> de novo.</li>
            </ol>
          ) : (
            <>
              <Label htmlFor="pin-numero">PIN</Label>
              <Input id="pin-numero" inputMode="numeric" maxLength={6} placeholder="000000" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
              <Button variant="link" className="h-auto justify-start p-0 text-xs" onClick={() => setEsqueciPin(true)}>Esqueci meu PIN</Button>
              <p className="text-xs text-muted-foreground">
                Já sabe o PIN? Desative a confirmação em duas etapas deste número e a conexão continua sem ela.
              </p>
              <Button variant="outline" size="sm" className="w-fit" disabled={desativarPinMutation.isPending && desativarPinMutation.variables?.phoneNumberId === pinNumero} onClick={() => pinNumero && desativarPinMutation.mutate({ phoneNumberId: pinNumero })}>
                {desativarPinMutation.isPending && desativarPinMutation.variables?.phoneNumberId === pinNumero ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Desativar confirmação em duas etapas
              </Button>
            </>
          )}
          <DialogFooter>
            {esqueciPin ? (
              <>
                <Button variant="outline" onClick={() => setEsqueciPin(false)}>Voltar</Button>
                <Button asChild><a href="https://business.facebook.com/wa/manage/phone-numbers/" target="_blank" rel="noreferrer">Abrir Gerenciador da Meta</a></Button>
              </>
            ) : (
              <Button disabled={pin.length !== 6 || finalizarMutation.isPending} onClick={() => pinNumero && finalizarMutation.mutate({ phoneNumberId: pinNumero, pin })}>
                {finalizarMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Concluir
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(criarPin)} onOpenChange={(aberto) => { if (!aberto && !finalizarMutation.isPending) { setCriarPin(null); setNovoPin(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar PIN e finalizar</DialogTitle>
            <DialogDescription>Escolha um PIN de 6 dígitos e anote-o. Ele protege o número e a Meta pode pedi-lo numa reconexão. Clique só uma vez: tentativas repetidas fazem a Meta pausar o número.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="criar-pin">Novo PIN</Label>
          <Input id="criar-pin" inputMode="numeric" maxLength={6} placeholder="000000" value={novoPin} onChange={(e) => setNovoPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <DialogFooter>
            <Button disabled={novoPin.length !== 6 || finalizarMutation.isPending} onClick={() => criarPin && finalizarMutation.mutate({ phoneNumberId: criarPin, pin: novoPin })}>
              {finalizarMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Salvar PIN e conectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(trocaPin)} onOpenChange={(aberto) => { if (!aberto && !trocaPinMutation.isPending) { setTrocaPin(null); setNovoPin(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar ou trocar PIN</DialogTitle>
            <DialogDescription>Escolha um PIN de 6 dígitos e guarde-o. A Meta pode pedir esse PIN se o número for reconectado.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="novo-pin">Novo PIN</Label>
          <Input id="novo-pin" inputMode="numeric" maxLength={6} placeholder="000000" value={novoPin} onChange={(e) => setNovoPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <DialogFooter>
            <Button disabled={novoPin.length !== 6 || trocaPinMutation.isPending} onClick={() => trocaPin && trocaPinMutation.mutate({ phoneNumberId: trocaPin, pin: novoPin })}>
              {trocaPinMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Salvar PIN
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(verificando)}
        onOpenChange={(aberto) => {
          if (!aberto) {
            setVerificando(null);
            setCodigo("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verificar número</DialogTitle>
            <DialogDescription>
              Receba o código da Meta em{" "}
              {verificacaoAtual?.display_phone_number ?? "seu número"} e confirme aqui
              para ativar o envio e o recebimento de mensagens.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={enviarCodigoMutation.isPending}
                onClick={() =>
                  verificando &&
                  enviarCodigoMutation.mutate({ phoneNumberId: verificando, metodo: "SMS" })
                }
              >
                Enviar por SMS
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={enviarCodigoMutation.isPending}
                onClick={() =>
                  verificando &&
                  enviarCodigoMutation.mutate({
                    phoneNumberId: verificando,
                    metodo: "VOICE",
                  })
                }
              >
                Receber ligação
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="codigo-whatsapp">Código de 6 dígitos</Label>
              <Input
                id="codigo-whatsapp"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              disabled={codigo.length !== 6 || confirmarCodigoMutation.isPending}
              onClick={() =>
                verificando &&
                confirmarCodigoMutation.mutate({ phoneNumberId: verificando, codigo })
              }
            >
              {confirmarCodigoMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Confirmar código
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
