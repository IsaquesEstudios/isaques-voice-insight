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
        compactOnMobile ? "p-3 sm:p-5" : "p-5",
        className,
      )}
    >
      <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-primary/5 blur-2xl transition-opacity group-hover:bg-primary/10" />
      <div className={cn("relative flex items-start justify-between", compactOnMobile ? "gap-2 sm:gap-3" : "gap-3")}>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase leading-tight tracking-wide text-muted-foreground">
            {label}
          </p>
          {loading ? (
            <Skeleton className={cn("w-28 bg-foreground/10", compactOnMobile ? "mt-2 h-7 sm:mt-3 sm:h-8" : "mt-3 h-8")} />
          ) : (
            <p className={cn("font-bold tracking-tight text-foreground", compactOnMobile ? "mt-1 text-2xl sm:mt-2 sm:text-3xl" : "mt-2 text-3xl")}>{value}</p>
          )}
          {hint ? <p className="mt-1 text-xs leading-tight text-muted-foreground">{hint}</p> : null}
        </div>
        <div
          className={cn(
            "grid shrink-0 place-items-center bg-primary/10 text-primary",
            compactOnMobile ? "h-8 w-8 rounded-full sm:h-10 sm:w-10 sm:rounded-xl" : "h-10 w-10 rounded-xl",
          )}
        >
          <Icon className={compactOnMobile ? "h-4 w-4 sm:h-5 sm:w-5" : "h-5 w-5"} />
        </div>
      </div>

      <div
        className={cn(
          "relative flex items-center gap-2",
          compactOnMobile ? "mt-2 sm:mt-4" : "mt-4",
          compactOnMobile && delta == null && !loading && "hidden sm:flex",
        )}
      >
        {loading ? (
          <Skeleton className="h-5 w-40 bg-foreground/10" />
        ) : delta == null ? (
          <span className="text-xs text-muted-foreground">Sem base de comparação</span>
        ) : (
          <>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                positive ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive",
              )}
            >
              {positive ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : (
                <ArrowDownRight className="h-3 w-3" />
              )}
              {positive ? "+" : ""}
              {delta.toFixed(1)}
              {deltaSuffix}
            </span>
            <span className="text-xs text-muted-foreground">{compareLabel}</span>
          </>
        )}
      </div>
    </Card>
  );
}
