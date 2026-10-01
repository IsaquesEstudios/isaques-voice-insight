import type { ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";

import { AppSidebar } from "@/components/app-sidebar";
import { AssinaturaGate } from "@/components/assinatura-gate";
import { Topbar } from "@/components/dashboard/topbar";
import { ReferralClaim } from "@/components/referral-capture";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  const protegido = pathname.startsWith("/whatsapp");
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <SidebarInset className="flex min-w-0 flex-1 flex-col bg-transparent">
          
          <ReferralClaim />
          <Topbar />
          <main className="flex-1 p-4 md:p-6 lg:p-8">
            {protegido ? <AssinaturaGate>{children}</AssinaturaGate> : children}
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
