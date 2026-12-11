import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, MessagesSquare, Send, Sparkles, UsersRound } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { ChannelActivityChart } from "@/components/dashboard/channel-activity-chart";
import { MetricCard } from "@/components/dashboard/metric-card";
import { QuickPanel } from "@/components/dashboard/quick-panel";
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
  // Altura que falta até o fim da tela, para os cards terminarem na borda inferior sem rolagem.
  const paineisRef = useRef<HTMLElement>(null);
  const [alturaPaineis, setAlturaPaineis] = useState("0px");
  useEffect(() => {
    const secao = paineisRef.current;
    if (!secao) return;
    const medir = () => {
      const main = secao.closest("main");
      const margem = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      const topo = secao.getBoundingClientRect().top + window.scrollY;
      setAlturaPaineis(`${Math.max(0, Math.floor(window.innerHeight - topo - margem))}px`);
    };
    medir();
    const observador = new ResizeObserver(medir);
    if (secao.parentElement) observador.observe(secao.parentElement);
    window.addEventListener("resize", medir);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, []);
  const number = (value: number | undefined) => new Intl.NumberFormat("pt-BR").format(value ?? 0);
  const semContagem = !!tokens.data && !tokens.data.disponivel;

  return (
    <DashboardShell>
      <div className="flex h-full min-h-0 flex-col gap-(--space-4) md:gap-(--space-6)">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-(--space-3) gap-y-(--space-2)">
          <div className="min-w-0">
            <h1 className="truncate text-(length:--text-xl) font-(number:--weight-bold) tracking-tight text-foreground sm:text-(length:--text-2xl)">Visão geral</h1>
          </div>
          <Select value={String(rangeDays)} onValueChange={(v) => setRangeDays(Number(v))}>
            <SelectTrigger className="h-(--control-sm) border-border/60 bg-card/60 text-(length:--text-xs) sm:h-(--control-md)">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Últimos 7 dias</SelectItem>
              <SelectItem value="14">Últimos 14 dias</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="90">Últimos 90 dias</SelectItem>
            </SelectContent>
          </Select>
          <p className="col-span-2 line-clamp-2 text-(length:--text-xs) text-muted-foreground sm:line-clamp-none sm:text-(length:--text-sm)">
            Acompanhe os canais e as atividades mais importantes da sua operação.
          </p>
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

        <section className="grid grid-cols-2 gap-(--space-3) sm:gap-(--space-4) xl:grid-cols-5">
          <MetricCard
            compactOnMobile
            label="Mensagens no WhatsApp"
            value={number(data?.summary.whatsappMessages)}
            hint={`Em ${number(data?.summary.whatsappConversations)} conversas no período`}
            icon={MessagesSquare}
            loading={overview.isPending}
          />
          <MetricCard
            compactOnMobile
            label="Contatos em campanhas"
            value={number(data?.summary.campaignContacts)}
            hint={`${number(data?.campaigns.sent)} envios concluídos`}
            icon={Send}
            loading={overview.isPending}
          />
          <MetricCard
            compactOnMobile
            label="Conversas não lidas"
            value={number(data?.whatsapp.unread)}
            hint="Pendências para a equipe"
            icon={UsersRound}
            loading={overview.isPending}
          />
          <MetricCard
            compactOnMobile
            label="Reuniões no período"
            value={number(data?.summary.meetings)}
            hint={`${number(data?.meetings.transcripts)} com ata disponível`}
            icon={CalendarDays}
            loading={overview.isPending}
          />
          <MetricCard
            compactOnMobile
            className="col-span-2 sm:col-span-1"
            label="Tokens de IA (Gemini)"
            value={number(tokens.data?.total)}
            hint={
              semContagem
                ? "Contagem ainda não ativada no banco"
                : `Entrada ${number(tokens.data?.prompt)} · Resposta ${number(tokens.data?.output)} · Cache ${number(tokens.data?.cached)} · ${number(tokens.data?.respostas)} respostas`
            }
            icon={Sparkles}
            loading={tokens.isPending}
          />
        </section>

        <section
          ref={paineisRef}
          style={{ "--altura-paineis": alturaPaineis } as CSSProperties}
          className="grid min-h-0 flex-1 grid-cols-1 gap-(--space-4) xl:min-h-(--altura-paineis) xl:grid-cols-3"
        >
          <div className="xl:col-span-2">
            <ChannelActivityChart
              data={data?.chart ?? []}
              rangeDays={rangeDays}
              loading={overview.isPending}
            />
          </div>
          <div className="xl:relative xl:col-span-1 xl:row-span-2">
            <div className="xl:absolute xl:inset-0">
              <RecentActivity items={data?.activity ?? []} loading={overview.isPending} />
            </div>
          </div>
          <div className="hidden xl:col-span-2 xl:block">
            <QuickPanel />
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
