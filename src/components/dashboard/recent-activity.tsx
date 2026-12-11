import { Link } from "@tanstack/react-router";
import { CalendarDays, MessageCircle, Send } from "lucide-react";

import { Card, Avatar } from "@/design-system/the-cozy-codex-533835";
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
    <Card className="flex h-full flex-col">
      <header className="mb-[var(--space-2)] sm:mb-[var(--space-3)]">
        <h2 className="text-[length:var(--text-md)] font-[number:var(--weight-semibold)]">Atividade recente</h2>
        <p className="text-[length:var(--text-xs)] text-muted-foreground">Últimas movimentações da operação</p>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-2)] overflow-visible xl:flex-wrap xl:content-start xl:overflow-hidden">
        {loading ? (
          <p role="status" className="text-[length:var(--text-sm)] text-muted-foreground">Carregando atividades…</p>
        ) : items.length === 0 ? (
          <div className="grid w-full flex-1 place-items-center text-[length:var(--text-sm)] text-muted-foreground">Nenhuma atividade recente.</div>
        ) : (
          items.map((item) => {
            const Icon = icons[item.kind];
            return (
              <Link
                key={item.id}
                to={item.href}
                className="flex w-full items-center gap-[var(--space-3)] rounded-[var(--radius-md)] px-[var(--space-2)] py-[var(--space-1)] hover:bg-muted"
              >
                <Avatar size="sm" aria-hidden="true"><Icon className="h-[var(--space-4)] w-[var(--space-4)]" /></Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-[var(--space-3)]">
                    <p className="min-w-0 truncate text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">{item.title}</p>
                    <span className="shrink-0 text-[length:var(--text-xs)] text-muted-foreground">{relativeTime(item.occurredAt)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-[var(--space-3)]">
                    <p className="min-w-0 truncate text-[length:var(--text-xs)] text-muted-foreground">{item.detail}</p>
                    <span className="shrink-0 text-[length:var(--text-xs)] font-[number:var(--weight-medium)] text-primary">{item.status}</span>
                  </div>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </Card>
  );
}