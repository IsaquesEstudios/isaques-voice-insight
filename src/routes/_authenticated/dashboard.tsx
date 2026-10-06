import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, MessageCircle, MessagesSquare, PhoneCall, Send, UsersRound } from "lucide-react";
import { useState } from "react";

import { ChannelActivityChart } from "@/components/dashboard/channel-activity-chart";
import { MetricCard } from "@/components/dashboard/metric-card";
import { ModuleOverviewCard } from "@/components/dashboard/module-overview-card";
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
import { getDashboardOverview } from "@/lib/dashboard.functions";
import { getVoiceDashboardOverview } from "@/lib/ligacao.functions";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardPage,
  head: () => ({
    meta: [
      { title: "Dashboard geral | Omniasyn" },
      {
        name: "description",
        content:
          "Acompanhe WhatsApp, disparos, reuniões e voz em uma visão geral da sua operação.",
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
  const voiceOverviewFn = useServerFn(getVoiceDashboardOverview);
  const overview = useQuery({
    queryKey: ["dashboard-overview", rangeDays],
    queryFn: () => overviewFn({ data: { days: rangeDays } }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const voiceOverview = useQuery({
    queryKey: ["dashboard-voice-overview", rangeDays],
    queryFn: () => voiceOverviewFn({ data: { days: rangeDays } }),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const data = overview.data;
  const percent = (value: number | null) => value == null ? "—" : `${value.toFixed(1).replace(".", ",")}%`;
  const number = (value: number | undefined) => new Intl.NumberFormat("pt-BR").format(value ?? 0);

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
            <AlertDescription>Os dados continuam disponíveis nas páginas de cada canal. Tente novamente em instantes.</AlertDescription>
          </Alert>
        ) : null}

        <section>
          <div className="mb-3">
            <h2 className="text-base font-semibold text-foreground">Canais da operação</h2>
            <p className="mt-1 text-xs text-muted-foreground">Os principais números de cada canal</p>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ModuleOverviewCard
              title="Voz"
              description={`Ligações e campanhas · ${rangeDays} dias`}
              icon={PhoneCall}
              href="/ligacao"
              loading={voiceOverview.isPending}
              stats={[
                { label: "Números ativos", value: number(voiceOverview.data?.activeNumbers), tone: "success" },
                { label: "Campanhas ativas", value: number(voiceOverview.data?.activeCampaigns) },
                { label: "Ligações realizadas", value: voiceOverview.data?.completedCalls == null ? "Indisponível" : number(voiceOverview.data.completedCalls) },
                { label: "Transferências feitas", value: voiceOverview.data?.transfers == null ? "Indisponível" : number(voiceOverview.data.transfers) },
              ]}
            />
            <ModuleOverviewCard
              title="WhatsApp"
              description="Conversas e atendimento"
              icon={MessageCircle}
              href="/whatsapp"
              loading={overview.isPending}
              stats={[
                { label: "Números ativos", value: number(data?.whatsapp.connectedNumbers), tone: "success" },
                { label: "Conversas ativas (24h)", value: number(data?.whatsapp.activeConversations) },
                { label: "Mensagens não lidas", value: number(data?.whatsapp.unread), tone: data?.whatsapp.unread ? "warning" : "default" },
                { label: "Atendentes ativos", value: number(data?.whatsapp.aiActive) },
              ]}
            />
            <ModuleOverviewCard
              title="Disparos"
              description={`Campanhas no WhatsApp · ${rangeDays} dias`}
              icon={Send}
              href="/whatsapp-disparos"
              loading={overview.isPending}
              stats={[
                { label: "Campanhas ativas", value: number(data?.campaigns.active), tone: data?.campaigns.active ? "success" : "default" },
                { label: "Agendadas", value: number(data?.campaigns.scheduled) },
                { label: "Taxa de envio", value: percent(data?.campaigns.deliveryRate ?? null), tone: "success" },
                { label: "Falhas", value: number(data?.campaigns.failed), tone: data?.campaigns.failed ? "danger" : "default" },
              ]}
            />
            <ModuleOverviewCard
              title="Reuniões"
              description="Agenda e salas em tempo real"
              icon={CalendarDays}
              href="/reunioes"
              loading={overview.isPending}
              stats={[
                { label: "Reuniões hoje", value: number(data?.meetings.today) },
                { label: "Reuniões agendadas", value: number(data?.meetings.scheduled) },
                { label: "Reuniões feitas", value: number(data?.meetings.completed) },
                { label: "Acontecendo agora", value: number(data?.meetings.live), tone: data?.meetings.live ? "success" : "default" },
              ]}
            />
          </div>
        </section>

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

        <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <ChannelActivityChart data={data?.chart ?? []} rangeDays={rangeDays} loading={overview.isPending} />
          </div>
          <div className="xl:col-span-1">
            <RecentActivity items={data?.activity ?? []} loading={overview.isPending} />
          </div>
        </section>

      </div>
    </DashboardShell>
  );
}
