import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string;
  delta?: number | null;
  hint?: string;
  icon: LucideIcon;
  loading?: boolean;
  deltaSuffix?: string;
  compareLabel?: string;
  compactOnMobile?: boolean;
  className?: string;
}

export function MetricCard({
  label,
  value,
  delta,
  hint,
  icon: Icon,
  loading,
  deltaSuffix = "%",
  compareLabel = "vs. período anterior",
  compactOnMobile = false,
  className,
}: MetricCardProps) {
  const positive = (delta ?? 0) >= 0;
  return (
    <Card
      className={cn(
        "group relative overflow-hidden border-border bg-card/20 backdrop-blur-2xl transition-all hover:border-primary/30 hover:shadow-glow",
        compactOnMobile ? "p-(--space-3) sm:p-(--space-5)" : "p-(--space-5)",
        className,
      )}
    >
      <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-primary/5 blur-2xl transition-opacity group-hover:bg-primary/10" />
      <div className={cn("relative flex items-start justify-between", compactOnMobile ? "gap-(--space-2) sm:gap-(--space-3)" : "gap-(--space-3)")}>
        <div className="min-w-0 flex-1">
          <p className="text-(length:--text-xs) font-(number:--weight-medium) uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          {loading ? (
            <Skeleton className={cn("w-full bg-foreground/10", compactOnMobile ? "mt-(--space-2) h-(--space-6) sm:mt-(--space-3) sm:h-(--space-8)" : "mt-(--space-3) h-(--space-8)")} />
          ) : (
            <p className={cn("font-(number:--weight-bold) tracking-tight text-foreground", compactOnMobile ? "mt-(--space-1) text-(length:--text-xl) sm:mt-(--space-2) sm:text-(length:--text-2xl)" : "mt-(--space-2) text-(length:--text-2xl)")}>{value}</p>
          )}
          {hint ? <p className="mt-(--space-1) text-(length:--text-xs) text-muted-foreground">{hint}</p> : null}
        </div>
        <div
          className={cn(
            "grid shrink-0 place-items-center bg-primary/10 text-primary",
            compactOnMobile ? "h-(--space-8) w-(--space-8) rounded-(--radius-full) sm:h-(--space-10) sm:w-(--space-10) sm:rounded-(--radius-xl)" : "h-(--space-10) w-(--space-10) rounded-(--radius-xl)",
          )}
        >
          <Icon className={compactOnMobile ? "h-(--space-4) w-(--space-4) sm:h-(--space-5) sm:w-(--space-5)" : "h-(--space-5) w-(--space-5)"} />
        </div>
      </div>

      <div
        className={cn(
          "relative flex items-center gap-(--space-2)",
          compactOnMobile ? "mt-(--space-2) sm:mt-(--space-4)" : "mt-(--space-4)",
          compactOnMobile && delta == null && !loading && "hidden sm:flex",
        )}
      >
        {loading ? (
          <Skeleton className="h-(--space-5) w-full bg-foreground/10" />
        ) : delta == null ? (
          <span className="text-(length:--text-xs) text-muted-foreground">Sem base de comparação</span>
        ) : (
          <>
            <span
              className={cn(
                "inline-flex items-center gap-(--space-1) rounded-(--radius-full) px-(--space-2) py-(--space-1) text-(length:--text-xs) font-(number:--weight-semibold)",
                positive ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive",
              )}
            >
              {positive ? (
                <ArrowUpRight className="h-(--space-3) w-(--space-3)" />
              ) : (
                <ArrowDownRight className="h-(--space-3) w-(--space-3)" />
              )}
              {positive ? "+" : ""}
              {delta.toFixed(1)}
              {deltaSuffix}
            </span>
            <span className="text-(length:--text-xs) text-muted-foreground">{compareLabel}</span>
          </>
        )}
      </div>
    </Card>
  );
}
