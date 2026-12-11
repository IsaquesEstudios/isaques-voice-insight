import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { DashboardOverview } from "@/lib/dashboard.functions";

export function ChannelActivityChart({
  data,
  loading,
  rangeDays,
}: {
  data: DashboardOverview["chart"];
  loading?: boolean;
  rangeDays: number;
}) {
  const hasData = data.some((point) => point.whatsapp + point.disparos + point.reunioes > 0);

  return (
    <Card className="h-full rounded-(--radius-md) border-border bg-card/40 shadow-(--shadow-sm) backdrop-blur-xl">
      <CardHeader className="flex flex-col gap-(--space-2) space-y-0 pb-(--space-2) sm:flex-row sm:items-start sm:justify-between sm:gap-(--space-4)">
        <div className="min-w-0">
          <CardTitle className="text-(length:--text-md)">Atividade por canal</CardTitle>
          <p className="mt-(--space-1) text-(length:--text-xs) text-muted-foreground">Movimentações dos últimos {rangeDays} dias</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-(--space-3) gap-y-(--space-1) text-(length:--text-xs)">
          <span className="inline-flex items-center gap-(--space-1) text-muted-foreground"><span className="h-(--space-2) w-(--space-2) rounded-(--radius-full) bg-primary" />WhatsApp</span>
          <span className="inline-flex items-center gap-(--space-1) text-muted-foreground"><span className="h-(--space-2) w-(--space-2) rounded-(--radius-full) bg-success" />Disparos</span>
          <span className="inline-flex items-center gap-(--space-1) text-muted-foreground"><span className="h-(--space-2) w-(--space-2) rounded-(--radius-full) bg-warning" />Reuniões</span>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col pt-(--space-2) sm:pt-(--space-4)">
        <div className="aspect-video w-full xl:aspect-auto xl:h-full xl:min-h-(--space-12)">
          {loading ? (
            <Skeleton className="h-full w-full rounded-(--radius-md)" />
          ) : !hasData ? (
            <div className="grid h-full place-items-center rounded-(--radius-md) border border-dashed border-border text-(length:--text-sm) text-muted-foreground">
              Nenhuma atividade registrada neste período.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="var(--space-1) var(--space-1)" />
                <XAxis dataKey="label" stroke="var(--color-muted-foreground)" tickLine={false} axisLine={false} fontSize="var(--text-xs)" minTickGap={18} />
                <YAxis stroke="var(--color-muted-foreground)" tickLine={false} axisLine={false} fontSize="var(--text-xs)" allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: "var(--color-muted)", opacity: "var(--ghost)" }}
                  contentStyle={{
                    background: "var(--color-popover)",
                    border: "var(--border-width) solid var(--color-border)",
                    borderRadius: "var(--radius-md)",
                    fontSize: "var(--text-xs)",
                    color: "var(--color-popover-foreground)",
                  }}
                />
                <Bar name="WhatsApp" dataKey="whatsapp" stackId="activity" fill="var(--color-primary)" />
                <Bar name="Disparos entregues" dataKey="disparos" stackId="activity" fill="var(--color-success)" />
                <Bar name="Reuniões" dataKey="reunioes" stackId="activity" fill="var(--color-warning)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}