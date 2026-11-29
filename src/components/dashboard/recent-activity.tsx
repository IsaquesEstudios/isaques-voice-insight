import { Link } from "@tanstack/react-router";
import { CalendarDays, MessageCircle, Send } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardOverview } from "@/lib/dashboard.functions";

const icons = {
  whatsapp: MessageCircle,
  disparo: Send,
  reuniao: CalendarDays,
};

function relativeTime(value: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}

export function RecentActivity({ items, loading }: { items: DashboardOverview["activity"]; loading?: boolean }) {
  return (
    <Card className="flex h-full min-h-[480px] flex-col rounded-lg border-border bg-card/40 shadow-sm backdrop-blur-xl">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Atividade recente</CardTitle>
        <p className="text-xs text-muted-foreground">Últimas movimentações da operação</p>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {loading ? (
          Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-14 w-full" />)
        ) : items.length === 0 ? (
          <div className="grid h-full min-h-[420px] place-items-center text-sm text-muted-foreground">Nenhuma atividade recente.</div>
        ) : (
          items.map((item) => {
            const Icon = icons[item.kind];
            return (
              <Link
                key={item.id}
                to={item.href}
                className="flex flex-1 items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-muted/70"
              >
                <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-foreground break-words">{item.title}</p>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{relativeTime(item.occurredAt)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground break-words">{item.detail}</p>
                  <p className="mt-1 text-[11px] font-medium text-primary">{item.status}</p>
                </div>
              </Link>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}