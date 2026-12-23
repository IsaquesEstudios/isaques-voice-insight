import { Link } from "@tanstack/react-router";
import { AudioLines, Bot, Hash, History, Megaphone, PhoneCall, Wallet } from "lucide-react";

import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";
import { cn } from "@/lib/utils";

const PAGINAS = [
  { to: "/ligacao", nome: "Ligar", icon: PhoneCall },
  { to: "/ligacao-numeros", nome: "Números", icon: Hash },
  { to: "/atendente-ia", nome: "Recepcionista IA", icon: Bot },
  { to: "/ia-audio", nome: "IA de áudio", icon: AudioLines },
  { to: "/campanhas", nome: "Campanhas", icon: Megaphone },
  { to: "/ligacao-historico", nome: "Histórico", icon: History },
  { to: "/cobranca", nome: "Saldo", icon: Wallet },
] as const;

/** Atalhos entre as telas de ligação, no topo de cada uma. */
export function LigacoesNav() {
  const acesso = useMeuAcesso();
  const visiveis = PAGINAS.filter((p) => podeAcessar(p.to, acesso.data));
  if (visiveis.length < 2) return null;
  return (
    <nav aria-label="Ligações" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {visiveis.map((p) => (
        <Link
          key={p.to}
          to={p.to}
          className="flex shrink-0 items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          activeProps={{ className: cn("border-primary/40 bg-primary/10 font-medium text-foreground"), "aria-current": "page" }}
        >
          <p.icon className="h-4 w-4" />
          {p.nome}
        </Link>
      ))}
    </nav>
  );
}
