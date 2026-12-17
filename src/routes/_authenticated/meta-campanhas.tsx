import { createFileRoute } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard/shell";
import { MarketingPage } from "@/components/meta-marketing/marketing-page";

export const Route = createFileRoute("/_authenticated/meta-campanhas")({
  validateSearch: (search: Record<string, unknown>): { conta?: string } => ({ ...(typeof search["conta"] === "string" ? { conta: search["conta"] } : {}) }),
  head: () => ({ meta: [
    { title: "Gestão de anúncios — Omniasyn" },
    { name: "description", content: "Gestão de anúncios da Meta na Omniasyn. Integração em preparação." },
    { property: "og:title", content: "Gestão de anúncios — Omniasyn" },
    { property: "og:description", content: "Anúncios Meta: integração em preparação." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: Pagina,
});

function Pagina() {
  const { conta } = Route.useSearch();
  const navegar = Route.useNavigate();
  return <DashboardShell><MarketingPage pagina="campanhas" contaId={conta ?? ""} onContaChange={id => void navegar({ search: { conta: id } })} /></DashboardShell>;
}
