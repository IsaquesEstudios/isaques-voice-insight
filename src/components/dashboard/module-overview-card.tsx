import { Link } from "@tanstack/react-router";
import { type LucideIcon } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type Stat = { label: string; value: string; tone?: "default" | "success" | "warning" | "danger" };

const toneClass = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
};

export function ModuleOverviewCard({
  title,
  description,
  icon: Icon,
  href,
  stats,
  loading,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  href: "/ligacao" | "/whatsapp" | "/whatsapp-disparos" | "/reunioes";
  stats: Stat[];
  loading?: boolean;
}) {
  return (
    <Card className="group overflow-hidden rounded-2xl border-border bg-card/20 shadow-none backdrop-blur-2xl transition-colors hover:border-primary/30">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 px-5 pb-2 pt-5">
        <div className="min-w-0">
          <CardTitle className="text-xs font-medium uppercase tracking-normal text-muted-foreground">{title}</CardTitle>
          <p className="mt-1.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <Link
          to={href}
          aria-label={`Abrir ${title}`}
          title={`Abrir ${title}`}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon className="h-5 w-5" />
        </Link>
      </CardHeader>
      <CardContent className="px-5 pb-5 pt-3">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="min-w-0"
            >
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              {loading ? (
                <Skeleton className="mt-2 h-6 w-16" />
              ) : (
                <p className={`mt-1.5 break-words font-bold tabular-nums ${stat.value === "Indisponível" ? "text-base text-muted-foreground" : `text-3xl ${toneClass[stat.tone ?? "default"]}`}`}>{stat.value}</p>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}