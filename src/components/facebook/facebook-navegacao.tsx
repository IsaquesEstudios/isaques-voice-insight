import { Link, useRouterState } from "@tanstack/react-router";
import "@/components/whatsapp/redes-sociais-navegacao.css";

const paginas = [
  { titulo: "Messenger", url: "/facebook-messenger" },
  { titulo: "Métricas", url: "/facebook-metricas" },
  { titulo: "Configurações", url: "/facebook-configuracoes" },
] as const;

export function FacebookNavegacao() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  return <nav aria-label="Páginas do Facebook" className="redes-sociais-paginas">{paginas.map((p) =>
    <Link key={p.url} to={p.url} preload="intent" aria-current={pathname === p.url ? "page" : undefined}
      className={`ds-button ds-button--sm ds-button--${pathname === p.url ? "primary" : "outline"}`}>{p.titulo}</Link>
  )}</nav>;
}