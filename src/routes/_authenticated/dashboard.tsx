import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarDays,
  Layers,
  MessagesSquare,
  Send,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { useState } from "react";

import { ChannelActivityChart } from "@/components/dashboard/channel-activity-chart";
import { MetricCard } from "@/components/dashboard/metric-card";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import { DashboardShell } from "@/components/dashboard/shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getDashboardOverview, getTokensIa } from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
  head: () => ({
    meta: [
      { title: "Dashboard geral | Omniasyn" },
      {
        name: "description",
        content: "Acompanhe WhatsApp, disparos, reuniões e voz em uma visão geral da sua operação.",
      },
      { property: "og:title", content: "Dashboard geral | Omniasyn" },
      {
        property: "og:description",
        content: "Acompanhe os principais canais e atividades da sua operação em um só lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function DashboardPage() {
  const [rangeDays, setRangeDays] = useState(30);
  const overviewFn = useServerFn(getDashboardOverview);
  const overview = useQuery({
    queryKey: ["dashboard-overview", rangeDays],
    queryFn: () => overviewFn({ data: { days: rangeDays } }),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const tokensFn = useServerFn(getTokensIa);
  const tokens = useQuery({
    queryKey: ["dashboard-tokens-ia", rangeDays],
    queryFn: () => tokensFn({ data: { days: rangeDays } }),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
  });
  const data = overview.data;
  const number = (value: number | undefined) => new Intl.NumberFormat("pt-BR").format(value ?? 0);
  const semContagem = !!tokens.data && !tokens.data.disponivel;

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Visão geral</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Acompanhe os canais e as atividades mais importantes da sua operação.
            </p>
          </div>
          <Select value={String(rangeDays)} onValueChange={(v) => setRangeDays(Number(v))}>
            <SelectTrigger className="h-9 w-[150px] border-border/60 bg-card/60 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Últimos 7 dias</SelectItem>
              <SelectItem value="14">Últimos 14 dias</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="90">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {overview.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Não foi possível atualizar o painel</AlertTitle>
            <AlertDescription>
              Os dados continuam disponíveis nas páginas de cada canal. Tente novamente em
              instantes.
            </AlertDescription>
          </Alert>
        ) : null}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Mensagens no WhatsApp"
            value={number(data?.summary.whatsappMessages)}
            hint={`Em ${number(data?.summary.whatsappConversations)} conversas no período`}
            icon={MessagesSquare}
            loading={overview.isPending}
          />
          <MetricCard
            label="Contatos em campanhas"
            value={number(data?.summary.campaignContacts)}
            hint={`${number(data?.campaigns.sent)} envios concluídos`}
            icon={Send}
            loading={overview.isPending}
          />
          <MetricCard
            label="Conversas não lidas"
            value={number(data?.whatsapp.unread)}
            hint="Pendências para a equipe"
            icon={UsersRound}
            loading={overview.isPending}
          />
          <MetricCard
            label="Reuniões no período"
            value={number(data?.summary.meetings)}
            hint={`${number(data?.meetings.transcripts)} com ata disponível`}
            icon={CalendarDays}
            loading={overview.isPending}
          />
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <MetricCard
            label="Tokens no período"
            value={number(tokens.data?.total)}
            hint={semContagem ? "Contagem ainda não ativada no banco" : "Somando entrada, resposta e cache"}
            icon={Sparkles}
            loading={tokens.isPending}
          />
          <MetricCard
            label="Entrada"
            value={number(tokens.data?.prompt)}
            hint="Instruções e histórico"
            icon={ArrowDownToLine}
            loading={tokens.isPending}
          />
          <MetricCard
            label="Resposta"
            value={number(tokens.data?.output)}
            hint="Inclui o raciocínio interno"
            icon={ArrowUpFromLine}
            loading={tokens.isPending}
          />
          <MetricCard
            label="Cache"
            value={number(tokens.data?.cached)}
            hint="Trechos reaproveitados"
            icon={Layers}
            loading={tokens.isPending}
          />
          <div className="sm:col-span-2 xl:col-span-1">
            <MetricCard
              label="Respostas da IA"
              value={number(tokens.data?.respostas)}
              hint="Mensagens respondidas no período"
              icon={MessagesSquare}
              loading={tokens.isPending}
            />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <ChannelActivityChart
              data={data?.chart ?? []}
              rangeDays={rangeDays}
              loading={overview.isPending}
            />
          </div>
          <div className="xl:col-span-1">
            <RecentActivity items={data?.activity ?? []} loading={overview.isPending} />
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
