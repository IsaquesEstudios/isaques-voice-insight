import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/design-system/the-cozy-codex-533835";
import type { ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import "./redes-sociais-navegacao.css";

export function RedesSociaisFaixa({ children, navegacao }: { children: ReactNode; navegacao: ReactNode }) {
  const mobile = useIsMobile();
  return <div className={`redes-sociais-faixa ${mobile ? "is-mobile" : ""}`}><div>{children}</div><div>{navegacao}</div></div>;
}

/** Marca do WhatsApp em traço, herdando a cor do texto. */
export function WhatsappIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.6.13-.14.3-.35.44-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.45-5.03c0-5.2 4.24-9.44 9.45-9.44a9.4 9.4 0 0 1 9.44 9.45c0 5.2-4.24 9.44-9.45 9.44m8.04-17.48A11.3 11.3 0 0 0 12.05.7C5.78.7.68 5.8.68 12.06c0 2 .52 3.96 1.52 5.68L.58 23.7l6.1-1.6a11.3 11.3 0 0 0 5.37 1.37h.01c6.26 0 11.37-5.1 11.37-11.37 0-3.04-1.18-5.89-3.34-8.04" />
    </svg>
  );
}

const paginas = [
  { titulo: "Conversas", url: "/whatsapp" },
  { titulo: "Números", url: "/whatsapp-numeros" },
  { titulo: "Templates", url: "/whatsapp-templates" },
  { titulo: "Disparos", url: "/whatsapp-disparos" },
  { titulo: "Grupos", url: "/whatsapp-grupos" },
] as const;

/** Atalhos entre as páginas do WhatsApp, à direita da faixa superior. */
export function WhatsappNavegacao() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  return (
    <nav aria-label="Páginas do WhatsApp" className="redes-sociais-paginas">
      {paginas.map((p) => (
        <Link key={p.url} to={p.url} preload="intent" aria-current={pathname === p.url ? "page" : undefined}>
          <Button type="button" tabIndex={-1} size="sm" variant={pathname === p.url ? "primary" : "outline"}>
            {p.titulo}
          </Button>
        </Link>
      ))}
    </nav>
  );
}
