import { useEffect, useState, type ReactNode } from "react";
import { AudioFlutuante } from "@/components/audio-flutuante";
import { RedirecionamentosFlutuante } from "@/components/redirecionamentos-flutuante";
import { Link, useLocation } from "@tanstack/react-router";
import { Loader2, Lock } from "lucide-react";

import { AppSidebar } from "@/components/app-sidebar";
import { AssinaturaGate } from "@/components/assinatura-gate";
import { Topbar } from "@/components/dashboard/topbar";
import { PlanoBoasVindas } from "@/components/plano-boas-vindas";
import { ReferralClaim } from "@/components/referral-capture";
import { Button } from "@/components/ui/button";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

// Lembra se o menu lateral foi aberto, mesmo trocando de página.
let menuAberto: boolean | null = null;
const CHAVE_MENU = "omniasyn-menu-expandido";

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  // Sem assinatura nem cortesia, só ficam abertas a cobrança, o perfil e o programa de indicação.
  const protegido = !["/cobranca", "/configuracoes", "/ganhe-conosco"].some((p) => pathname.startsWith(p));
  const acesso = useMeuAcesso();
  const liberado = podeAcessar(pathname, acesso.data);
  const [aberto, setAberto] = useState(menuAberto ?? true);
  useEffect(() => {
    if (menuAberto === null) {
      menuAberto = localStorage.getItem(CHAVE_MENU) !== "0";
      setAberto(menuAberto);
    }
  }, []);
  const mudarMenu = (v: boolean) => {
    menuAberto = v;
    setAberto(v);
    try { localStorage.setItem(CHAVE_MENU, v ? "1" : "0"); } catch { /* ignora */ }
  };
  return (
    <SidebarProvider open={aberto} onOpenChange={mudarMenu}>
      <AudioFlutuante />
      {liberado && (podeAcessar("/whatsapp", acesso.data) || podeAcessar("/instagram-direct", acesso.data) || podeAcessar("/facebook-messenger", acesso.data)) ? <RedirecionamentosFlutuante whatsapp={podeAcessar("/whatsapp", acesso.data)} instagram={podeAcessar("/instagram-direct", acesso.data)} facebook={podeAcessar("/facebook-messenger", acesso.data)} /> : null}
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <SidebarInset className="flex min-w-0 flex-1 flex-col bg-transparent">
          
          <ReferralClaim />
          {acesso.data ? <PlanoBoasVindas /> : null}
          <Topbar />
          <main className="min-w-0 w-full flex-1 p-4 md:p-6 lg:p-8">
            {!acesso.data && !acesso.isError ? (
              <div className="flex justify-center py-24 text-muted-foreground"><Loader2 className="animate-spin" /></div>
            ) : !liberado && !acesso.isError ? (
              <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-24 text-center">
                <div className="grid h-14 w-14 place-items-center rounded-lg bg-muted text-muted-foreground"><Lock /></div>
                <p className="font-semibold">Você não tem acesso a esta seção</p>
                <p className="text-sm text-muted-foreground">Peça ao administrador da conta para liberar.</p>
                <Button asChild variant="outline"><Link to="/dashboard">Ir para o início</Link></Button>
              </div>
            ) : protegido ? (
              <AssinaturaGate>{children}</AssinaturaGate>
            ) : (
              children
            )}
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
