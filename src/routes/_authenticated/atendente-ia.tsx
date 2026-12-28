import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, Phone, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { EscolhaAgente } from "@/components/ligacao/ligacao-ia-form";
import { LigacoesNav } from "@/components/voz/ligacoes-nav";
import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { translateError } from "@/lib/error-messages";
import { listarAtendentesIa, salvarAtendenteIa } from "@/lib/atendente-ia.functions";
import { moedaVoz } from "@/lib/voz-tarifas";
import { PRECO_VOZ } from "@/lib/vozes-atendente";


export const Route = createFileRoute("/_authenticated/atendente-ia")({
  head: () => ({
    meta: [
      { title: "Atendente por IA — Omniasyn" },
      {
        name: "description",
        content:
          "Configure o atendimento receptivo por IA de cada número: agente, saudação e transferências.",
      },
      { property: "og:title", content: "Atendente por IA — Omniasyn" },
      {
        property: "og:description",
        content: "Configure o atendimento receptivo por IA dos seus números.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AtendenteIaPage,
});

const E164_RE = /^\+[1-9]\d{7,14}$/;

function formatarE164(valor: string) {
  const digits = valor.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

type Departamento = { id: number; nome: string; numero: string };

type FormState = {
  usar_ia: boolean;
  saudacao: string;
  id_assistente: string;
  padrao: string;
  departamentos: Departamento[];
};

function AtendenteIaPage() {
  const queryClient = useQueryClient();
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({
    usar_ia: true,
    saudacao: "",
    id_assistente: "",
    padrao: "",
    departamentos: [],
  });

  const atendentes = useQuery({
    queryKey: ["atendentes-ia"],
    queryFn: () => listarAtendentesIa(),
  });

  const itens = atendentes.data?.ok ? atendentes.data.itens : [];

  const atual = useMemo(
    () => itens.find((i) => i.sip_trunk_id === selecionado) ?? null,
    [itens, selecionado],
  );

  useEffect(() => {
    if (!selecionado && itens.length > 0) setSelecionado(itens[0]!.sip_trunk_id);
  }, [itens, selecionado]);

  useEffect(() => {
    if (!atual) return;
    setForm({
      usar_ia: atual.usar_ia,
      saudacao: atual.saudacao,
      id_assistente: atual.id_assistente,
      padrao: atual.numero_transferencia_padrao ?? "",
      departamentos: Object.entries(atual.numeros_transferencia).map(([nome, numero], i) => ({
        id: i,
        nome,
        numero,
      })),
    });
  }, [atual]);

  const salvar = useMutation({
    mutationFn: async () => {
      if (!atual) throw new Error("Selecione um número.");
      if (form.usar_ia && !form.id_assistente && !atual.tem_texto_antigo) throw new Error("Escolha o agente de IA que vai atender este número.");
      const numeros_transferencia: Record<string, string> = {};
      for (const d of form.departamentos) {
        const nome = d.nome.trim();
        const numero = d.numero.trim();
        if (!nome && !numero) continue;
        if (!nome) throw new Error("Dê um nome para cada departamento.");
        if (!E164_RE.test(numero)) {
          throw new Error(`Número inválido em "${nome}". Use o formato +5511999999999.`);
        }
        numeros_transferencia[nome] = numero;
      }
      if (form.padrao && !E164_RE.test(form.padrao)) {
        throw new Error("Número de transferência padrão inválido.");
      }
      const res = await salvarAtendenteIa({
        data: {
          sip_trunk_id: atual.sip_trunk_id,
          telefone: atual.telefone,
          nome: atual.nome,
          usar_ia: form.usar_ia,
          id_assistente: form.id_assistente,
          saudacao: form.saudacao,
          numeros_transferencia,
          numero_transferencia_padrao: form.padrao,
        },
      });
      if (!res.ok) return res;

      if (!atual.telefone?.trim()) {
        throw new Error(
          "Este número não tem telefone cadastrado. Cadastre a linha novamente em Números.",
        );
      }

      return res;
    },
    onSuccess: (res) => {
      if (!res.ok) {
        toast.error(res.erro);
        return;
      }
      toast.success(res.mensagem ?? "Atendente configurado com sucesso!");
      void queryClient.invalidateQueries({ queryKey: ["atendentes-ia"] });
    },
    onError: (e) => toast.error(translateError(e)),
  });

  const carregando = atendentes.isLoading;

  return (
    <DashboardShell>
      <div className="space-y-6">
        <LigacoesNav />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Recepcionista IA</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Escolha um dos seus números e o agente de IA que vai atender as ligações dele.
          </p>
        </div>

        {atendentes.data && !atendentes.data.ok && (
          <Alert variant="destructive">
            <AlertDescription>{atendentes.data.erro}</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle className="text-base">Seus números</CardTitle>
              <CardDescription>Comprados ou cadastrados em Números.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {carregando ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-xl" />
                ))
              ) : itens.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum número ainda.{" "}
                  <Link to="/ligacao-numeros" className="font-medium text-primary underline-offset-4 hover:underline">Comprar ou cadastrar</Link>
                </p>
              ) : (
                itens.map((i) => {
                  const ativo = i.sip_trunk_id === selecionado;
                  return (
                    <button
                      key={i.sip_trunk_id || i.telefone}
                      type="button"
                      onClick={() => setSelecionado(i.sip_trunk_id)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                        ativo
                          ? "border-primary/50 bg-primary/10"
                          : "border-border hover:bg-foreground/[0.04]"
                      }`}
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        <Phone className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{i.nome}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {i.telefone}{i.sip_trunk_id ? "" : " • sem tronco"}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Bot className="h-4 w-4 text-primary" />
                    Configuração do atendimento
                  </CardTitle>
                  <CardDescription>
                    {atual ? `${atual.nome} — ${atual.telefone}` : "Selecione um número"}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor="usar-ia" className="text-xs text-muted-foreground">
                    Atender com IA
                  </Label>
                  <Switch
                    id="usar-ia"
                    checked={form.usar_ia}
                    disabled={!atual}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, usar_ia: v }))}
                  />
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {!atual ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Escolha um número à esquerda para configurar.
                </p>
              ) : (
                <>
                  {!atual.sip_trunk_id && (
                    <Alert variant="destructive">
                      <AlertDescription>
                        Esta linha ainda não tem o tronco SIP (ST_...) salvo. Cadastre a linha
                        novamente em Números antes de configurar a IA.
                      </AlertDescription>
                    </Alert>
                  )}

                  {form.usar_ia && (
                    <>
                      <EscolhaAgente
                        valor={form.id_assistente}
                        onChange={(id_assistente) => setForm((f) => ({ ...f, id_assistente }))}
                        semAgente={atual.tem_texto_antigo ? "Instruções antigas deste número" : null}
                      />
                      {!form.id_assistente && atual.tem_texto_antigo ? (
                        <p className="text-sm text-muted-foreground">Este número ainda atende com as instruções e a voz salvas antes nele. Escolha um agente para usar a mesma IA do WhatsApp e das ligações.</p>
                      ) : null}
                      <div className="space-y-2">
                        <Label htmlFor="saudacao">Saudação (primeira fala)</Label>
                        <Input
                          id="saudacao"
                          maxLength={1000}
                          value={form.saudacao}
                          onChange={(e) => setForm((f) => ({ ...f, saudacao: e.target.value }))}
                          placeholder="Olá! Bem-vindo à Clínica Sorriso. Como posso te ajudar hoje?"
                        />
                        <p className="text-sm text-muted-foreground">Escreva no idioma do agente. A ligação recebida custa {moedaVoz(PRECO_VOZ)} por minuto iniciado.</p>
                      </div>
                    </>
                  )}

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <Label>Números de transferência</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            departamentos: [
                              ...f.departamentos,
                              { id: Date.now(), nome: "", numero: "" },
                            ],
                          }))
                        }
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        Departamento
                      </Button>
                    </div>

                    {form.departamentos.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Nenhum departamento. A IA usará apenas o número padrão.
                      </p>
                    )}

                    {form.departamentos.map((d, idx) => (
                      <div key={d.id} className="flex gap-2">
                        <Input
                          className="flex-1"
                          value={d.nome}
                          placeholder="Vendas ou Planos"
                          onChange={(e) =>
                            setForm((f) => {
                              const deps = [...f.departamentos];
                              deps[idx] = { ...deps[idx]!, nome: e.target.value };
                              return { ...f, departamentos: deps };
                            })
                          }
                        />
                        <Input
                          className="w-52"
                          value={d.numero}
                          placeholder="+5511999991111"
                          onChange={(e) =>
                            setForm((f) => {
                              const deps = [...f.departamentos];
                              deps[idx] = { ...deps[idx]!, numero: formatarE164(e.target.value) };
                              return { ...f, departamentos: deps };
                            })
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              departamentos: f.departamentos.filter((x) => x.id !== d.id),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="padrao">Número de transferência padrão</Label>
                    <Input
                      id="padrao"
                      value={form.padrao}
                      placeholder="+5511999990000"
                      onChange={(e) =>
                        setForm((f) => ({ ...f, padrao: formatarE164(e.target.value) }))
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Usado quando a pessoa pede um humano sem dizer o departamento.
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      onClick={() => salvar.mutate()}
                      disabled={salvar.isPending || !atual.sip_trunk_id}
                    >
                      {salvar.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Salvar configuração
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}
