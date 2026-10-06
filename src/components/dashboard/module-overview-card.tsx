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
    <Card className="group overflow-hidden rounded-lg border-border/70 bg-card shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 border-b border-border/60 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-muted text-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
            <Icon className="h-[18px] w-[18px]" />
          </div>
          <div>
            <CardTitle className="text-[15px]">{title}</CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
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
      <CardContent className="p-0">
        <div className="grid grid-cols-2">
          {stats.map((stat, index) => (
            <div
              key={stat.label}
              className={`min-w-0 px-5 py-4 ${index % 2 === 1 ? "border-l border-border/60" : ""} ${index >= 2 ? "border-t border-border/60" : ""}`}
            >
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              {loading ? (
                <Skeleton className="mt-2 h-6 w-16" />
              ) : (
                <p className={`mt-1.5 truncate text-2xl font-semibold tabular-nums ${toneClass[stat.tone ?? "default"]}`}>{stat.value}</p>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}