import { Link } from "@tanstack/react-router";
import { ArrowUpRight, type LucideIcon } from "lucide-react";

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
    <Card className="group rounded-lg border-border bg-card/40 shadow-sm backdrop-blur-xl transition-colors hover:border-primary/30">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-4">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm">{title}</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        <Link
          to={href}
          aria-label={`Abrir ${title}`}
          className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          {stats.map((stat) => (
            <div key={stat.label} className="min-w-0 border-l border-border pl-3 first:border-l-0 first:pl-0 odd:first:border-l-0">
              <p className="truncate text-[11px] uppercase text-muted-foreground">{stat.label}</p>
              {loading ? (
                <Skeleton className="mt-2 h-6 w-16" />
              ) : (
                <p className={`mt-1 text-xl font-semibold ${toneClass[stat.tone ?? "default"]}`}>{stat.value}</p>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}