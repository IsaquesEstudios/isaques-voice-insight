import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bot, Check, Delete, Headset, Loader2, PhoneCall, PhoneOutgoing, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { ChamadaPc } from "@/components/ligacao/chamada-pc";
import { LINHAS_KEY, normalizePhone } from "@/components/ligacao/linhas-sip-card";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { translateError } from "@/lib/error-messages";
import { encerrarLigacaoPc, fazerLigacao, iniciarLigacaoPc, listarLinhasSip } from "@/lib/ligacao.functions";
import { listWhatsappAiAgents } from "@/lib/whatsapp-ai.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/ligacao")({
  head: () => ({
    meta: [
      { title: "Ligação — Omniasyn" },
      { name: "description", content: "Digite o número e ligue pelo computador, falando você mesmo ou com um assistente virtual." },
      { property: "og:title", content: "Ligação — Omniasyn" },
      { property: "og:description", content: "Ligue pelo computador, com sua voz ou com um assistente virtual." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LigacaoPage,
});

const E164_RE = /^\+[1-9]\d{7,14}$/;
const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "+", "0"] as const;
type Modo = "pc" | "ia";
type Chamada = { token: string; serverUrl: string; sala: string; numero: string };

function LigacaoPage() {
  const [destino, setDestino] = useState("");
  const [linhaId, setLinhaId] = useState("");
  const [modo, setModo] = useState<Modo>("pc");
  const [assistenteId, setAssistenteId] = useState("");
  const [funcionamento, setFuncionamento] = useState("");
  const [chamada, setChamada] = useState<Chamada | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const linhasQuery = useQuery({ queryKey: LINHAS_KEY, queryFn: () => listarLinhasSip(), retry: false });
  const linhas = linhasQuery.data?.ok ? linhasQuery.data.linhas : [];
  const erroLinhas = linhasQuery.data && !linhasQuery.data.ok ? linhasQuery.data.erro : null;

  const assistentesQuery = useQuery({
    queryKey: ["whatsapp-ai-agents"],
    queryFn: () => listWhatsappAiAgents(),
    enabled: modo === "ia",
  });
  const assistentes = (assistentesQuery.data ?? []) as { id: string; name: string }[];

  useEffect(() => {
    if (linhas.length && !linhas.some((l) => l.id === linhaId)) setLinhaId(linhas[0]!.id);
  }, [linhas, linhaId]);

  const numero = normalizePhone(destino);
  const destinoValido = E164_RE.test(numero);

  const ligarPc = useMutation({
    mutationFn: () => iniciarLigacaoPc({ data: { telefone_destino: numero, id_configuracao_sip: linhaId } }),
    onSuccess: (r) => {
      if (!r.ok) return void toast.error(r.erro);
      setAviso(null);
      setChamada({ token: r.token, serverUrl: r.serverUrl, sala: r.sala, numero });
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const ligarIa = useMutation({
    mutationFn: () =>
      fazerLigacao({
        data: {
          telefone_destino: numero,
          id_configuracao_sip: linhaId,
          ...(assistenteId ? { id_assistente: assistenteId } : {}),
          ...(funcionamento.trim() ? { prompt_funcionamento: funcionamento.trim() } : {}),
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) return void toast.error(r.erro);
      setAviso(`${r.mensagem} O assistente virtual conduz a conversa com ${numero}.`);
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const desligar = (motivo: string) => {
    if (!chamada) return;
    void encerrarLigacaoPc({ data: { sala: chamada.sala } }).catch(() => undefined);
    setChamada(null);
    setAviso(motivo);
  };

  const pendente = ligarPc.isPending || ligarIa.isPending;
  const podeLigar = destinoValido && !!linhaId && !pendente && (modo === "pc" || !!assistenteId);

  return (
    <DashboardShell>
      <div className="w-full min-w-0 space-y-6">
        <LigacoesNav />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Ligação</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Digite o número e ligue pelo computador: fale você mesmo ou deixe um assistente virtual conduzir.
          </p>
        </div>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PhoneOutgoing className="h-4 w-4 text-primary" />
              Fazer ligação
            </CardTitle>
            <CardDescription>A chamada sai pelo número escolhido e pode gerar custo na operadora.</CardDescription>
          </CardHeader>
          <CardContent>
            {chamada ? (
              <ChamadaPc token={chamada.token} serverUrl={chamada.serverUrl} numero={chamada.numero} onFim={desligar} />
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="destino">Número de destino</Label>
                    <Input
                      id="destino"
                      inputMode="tel"
                      placeholder="+5511999998888"
                      value={destino}
                      onChange={(e) => setDestino(e.target.value)}
                      aria-describedby="destino-ajuda"
                    />
                    <p id="destino-ajuda" className={cn("text-xs", destino && !destinoValido ? "text-destructive" : "text-muted-foreground")}>
                      Com código do país e DDD, por exemplo +5511999998888.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2" aria-label="Teclado numérico">
                    {TECLAS.map((t) => (
                      <Button key={t} type="button" variant="outline" onClick={() => setDestino((d) => d + t)}>
                        {t}
                      </Button>
                    ))}
                    <Button type="button" variant="outline" aria-label="Apagar último dígito" title="Apagar último dígito" onClick={() => setDestino((d) => d.slice(0, -1))}>
                      <Delete className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="linha-origem">Número de origem</Label>
                    <Select value={linhaId} onValueChange={setLinhaId} disabled={linhas.length === 0}>
                      <SelectTrigger id="linha-origem">
                        <SelectValue placeholder="Selecione um número" />
                      </SelectTrigger>
                      <SelectContent>
                        {linhas.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.nome_identificacao} — {l.telefone_associado}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {erroLinhas ? (
                      <p role="alert" className="text-xs text-destructive">{erroLinhas}</p>
                    ) : !linhasQuery.isLoading && linhas.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhum número cadastrado.{" "}
                        <Link to="/ligacao-numeros" className="font-medium text-primary underline-offset-4 hover:underline">
                          Comprar ou cadastrar um número
                        </Link>
                      </p>
                    ) : null}
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-foreground">Quem conversa</legend>
                    <div className="grid grid-cols-2 gap-2">
                      <Button type="button" variant={modo === "pc" ? "default" : "outline"} aria-pressed={modo === "pc"} onClick={() => setModo("pc")}>
                        <Headset className="mr-2 h-4 w-4" />
                        Eu, pelo computador
                      </Button>
                      <Button type="button" variant={modo === "ia" ? "default" : "outline"} aria-pressed={modo === "ia"} onClick={() => setModo("ia")}>
                        <Bot className="mr-2 h-4 w-4" />
                        Assistente virtual
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {modo === "pc"
                        ? "Você fala e ouve pelo microfone e pelo alto-falante deste computador."
                        : "O assistente escolhido faz a ligação e conversa no seu lugar."}
                    </p>
                  </fieldset>

                  {modo === "ia" ? (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="assistente-ligacao">Assistente virtual</Label>
                        <Select value={assistenteId} onValueChange={setAssistenteId} disabled={assistentes.length === 0}>
                          <SelectTrigger id="assistente-ligacao">
                            <SelectValue placeholder={assistentesQuery.isLoading ? "Carregando…" : "Escolha um assistente"} />
                          </SelectTrigger>
                          <SelectContent>
                            {assistentes.map((a) => (
                              <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {!assistentesQuery.isLoading && assistentes.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Nenhum assistente criado.{" "}
                            <Link to="/assistentes" className="font-medium text-primary underline-offset-4 hover:underline">Criar assistente</Link>
                          </p>
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="funcionamento-ligacao">Prompt de funcionamento (opcional)</Label>
                        <Textarea
                          id="funcionamento-ligacao"
                          rows={3}
                          maxLength={4000}
                          value={funcionamento}
                          onChange={(e) => setFuncionamento(e.target.value)}
                          placeholder="Contexto desta ligação: por que está ligando, o que confirmar e quando encerrar."
                        />
                      </div>
                    </>
                  ) : null}

                  <Button size="lg" className="w-full" disabled={!podeLigar} onClick={() => (modo === "pc" ? ligarPc.mutate() : ligarIa.mutate())}>
                    {pendente ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PhoneCall className="mr-2 h-4 w-4" />}
                    {pendente ? "Discando…" : "Ligar agora"}
                  </Button>
                </div>
              </div>
            )}

            {aviso && !chamada ? (
              <Alert className="mt-4 border-primary/30 bg-primary/5" role="status">
                {/não|bloqueou|sem ser/i.test(aviso) ? <TriangleAlert className="h-4 w-4" /> : <Check className="h-4 w-4 text-primary" />}
                <AlertDescription>{aviso}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
