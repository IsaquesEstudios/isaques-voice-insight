import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AtSign,
  BarChart3,
  CalendarCheck,
  Mail,
  Sparkles,
} from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  CHAVE_NOTIFICACOES,
  NOTIFICACOES_EMAIL,
  type NotificacaoEmailId,
} from "@/lib/emails-notificacoes";
import { translateError } from "@/lib/error-messages";
import { getEmailDestino, obterPreferenciasEmail, salvarPreferenciasEmail } from "@/lib/emails-notificacoes.functions";

export const Route = createFileRoute("/_authenticated/emails")({
  head: () => ({
    meta: [
      { title: "E-mails — Omniasyn" },
      {
        name: "description",
        content:
          "Notificações de reunião com cliente e métricas entregues por e-mail na sua conta Omniasyn.",
      },
      { property: "og:title", content: "E-mails — Omniasyn" },
      {
        property: "og:description",
        content: "Avisos de reunião e relatório de métricas direto no e-mail da sua conta.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EmailsPage,
});

const CHAVE_PREFERENCIAS = ["email-preferencias"] as const;

type Estado = Record<NotificacaoEmailId, boolean>;

const ESTADO_INICIAL: Estado = NOTIFICACOES_EMAIL.reduce(
  (acc, n) => ({ ...acc, [n.id]: n.padrao }),
  {} as Estado,
);

const ICONES = {
  reuniao: CalendarCheck,
  metricas: BarChart3,
} as const;

function EmailsPage() {
  const buscarDestino = useServerFn(getEmailDestino);
  const { data: destino } = useQuery({
    queryKey: ["email-destino"],
    queryFn: () => buscarDestino(),
    staleTime: 60_000,
  });

  const qc = useQueryClient();
  const lerPreferencias = useServerFn(obterPreferenciasEmail);
  const salvarPreferencias = useServerFn(salvarPreferenciasEmail);
  const preferencias = useQuery({ queryKey: CHAVE_PREFERENCIAS, queryFn: () => lerPreferencias() });
  const salvar = useMutation({
    mutationFn: (valores: Estado) => salvarPreferencias({ data: valores }),
    onSuccess: (_r, valores) => {
      qc.setQueryData(CHAVE_PREFERENCIAS, { salvo: true, valores });
      window.localStorage.removeItem(CHAVE_NOTIFICACOES);
    },
    onError: (e) => toast.error(translateError(e, "Não foi possível salvar o aviso.")),
  });
  const estado = (salvar.isPending ? salvar.variables : preferencias.data?.valores) ?? ESTADO_INICIAL;

  // A escolha antiga ficava só neste navegador: passa para a conta uma única vez.
  const nuncaSalvou = preferencias.data?.salvo === false;
  const { mutate } = salvar;
  useEffect(() => {
    if (!nuncaSalvou) return;
    try {
      const antigo = JSON.parse(window.localStorage.getItem(CHAVE_NOTIFICACOES) ?? "null") as Partial<Estado> | null;
      if (antigo) mutate({ reuniao: antigo.reuniao !== false, metricas: antigo.metricas !== false });
    } catch {
      // Sem preferência antiga válida: vale o padrão ligado.
    }
  }, [nuncaSalvou, mutate]);

  const email = destino?.email?.trim() ?? "";

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">E-mails</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Os avisos que a Omniasyn envia para você, e nada além disso.
            </p>
          </div>
          <Badge
            variant="outline"
            className="gap-1.5 border-border bg-foreground/[0.04] py-1"
          >
            <Mail className="h-3.5 w-3.5" />
            {NOTIFICACOES_EMAIL.length} notificações
          </Badge>
        </div>

        <Alert className="border-primary/40 bg-primary/[0.08] backdrop-blur-xl">
          <Sparkles className="h-4 w-4 text-primary" />
          <AlertTitle className="text-primary">
            Estamos trabalhando em estratégias de marketing por e-mail
          </AlertTitle>
          <AlertDescription className="text-foreground/80">
            Campanhas, sequências de follow-up e reativação de contatos ainda chegam aqui. Por
            enquanto, esta tela cuida apenas das notificações abaixo.
          </AlertDescription>
        </Alert>

        <Card className="border-border bg-card/20 backdrop-blur-2xl">
          <CardHeader className="flex flex-row items-center gap-2">
            <Mail className="h-4 w-4 text-primary" />
            <CardTitle className="text-base font-semibold">Notificações</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {NOTIFICACOES_EMAIL.map((n) => {
              const Icone = ICONES[n.id];
              return (
                <div
                  key={n.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-border bg-foreground/[0.04] p-4 backdrop-blur-xl"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background/40">
                      <Icone className="h-4 w-4 text-primary" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-foreground">{n.titulo}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                        {n.descricao}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={estado[n.id]}
                    disabled={!preferencias.data || salvar.isPending}
                    onCheckedChange={(v) => mutate({ ...estado, [n.id]: v })}
                    aria-label={n.titulo}
                  />
                </div>
              );
            })}

            <div className="rounded-xl border border-dashed border-border bg-background/40 p-4 backdrop-blur-xl">
              <div className="flex items-center gap-2">
                <AtSign className="h-3.5 w-3.5 text-primary" />
                <p className="text-xs font-semibold text-foreground">
                  {email ? `Chega em: ${email}` : "Nenhum e-mail cadastrado nesta conta"}
                </p>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                {email
                  ? "E-mail usado no cadastro da Omniasyn, sempre no nome do dono da conta."
                  : "Adicione o e-mail do dono da conta para que os avisos tenham destino."}
              </p>
              {!email && (
                <div className="mt-3 flex justify-end">
                  <Link
                    to="/configuracoes"
                    className="text-[11px] font-medium text-primary underline underline-offset-4"
                  >
                    Abrir Configurações
                  </Link>
                </div>
              )}
            </div>

            <p className="text-[11px] text-muted-foreground">
              Os avisos saem pelo e-mail da Omniasyn. Se não encontrar, confira a caixa de spam.
            </p>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
