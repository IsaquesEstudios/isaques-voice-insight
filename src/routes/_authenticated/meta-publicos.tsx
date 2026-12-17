import { createFileRoute } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard/shell";
import { MarketingPage } from "@/components/meta-marketing/marketing-page";

export const Route = createFileRoute("/_authenticated/meta-publicos")({
  validateSearch: (search: Record<string, unknown>): { conta?: string } => ({ ...(typeof search["conta"] === "string" ? { conta: search["conta"] } : {}) }),
  head: () => ({ meta: [
    { title: "Públicos e remarketing — Omniasyn" },
    { name: "description", content: "Públicos e remarketing da Meta na Omniasyn. Integração em preparação." },
    { property: "og:title", content: "Públicos e remarketing — Omniasyn" },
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
  return <DashboardShell><MarketingPage pagina="publicos" contaId={conta ?? ""} onContaChange={id => void navegar({ search: { conta: id } })} /></DashboardShell>;
}
