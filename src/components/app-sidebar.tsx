import { Link, useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Bot,
  PhoneCall,
  Headphones,
  Megaphone,
  Video,
  Settings,
  Hash,
  MessageCircle,
  Users,
  KeyRound,
  Workflow,
  FileText,
  Send,
  Gift,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { BrandLogo } from "@/components/brand-logo";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";


type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  activePaths?: string[];
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

const groups: NavGroup[] = [
  {
    label: "Plataforma",
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      {
        title: "Assistentes Virtuais",
        url: "/assistentes",
        icon: Bot,
        activePaths: ["/assistentes"],
      },
    ],
  },
  {
    label: "Ligação",
    items: [
      { title: "Ligação", url: "/ligacao", icon: PhoneCall },
      { title: "Recepcionista", url: "/atendente-ia", icon: Headphones },
      { title: "Campanhas", url: "/campanhas", icon: Megaphone },
    ],
  },
  {
    label: "WhatsApp",
    items: [
      { title: "Números de WhatsApp", url: "/whatsapp-numeros", icon: Hash },
      { title: "Modelos", url: "/whatsapp-templates", icon: FileText },
      { title: "Disparos", url: "/whatsapp-disparos", icon: Send },
      { title: "Fluxos", url: "/whatsapp-fluxos", icon: Workflow },
      { title: "WhatsApp", url: "/whatsapp", icon: MessageCircle },
    ],
  },
  {
    label: "Outros",
    items: [
      { title: "Reunião em vídeo", url: "/reunioes", icon: Video },
      { title: "Equipe", url: "/equipe", icon: Users },
      { title: "API", url: "/chaves-api", icon: KeyRound },
      { title: "Configurações", url: "/configuracoes", icon: Settings },
      { title: "Ganhe conosco", url: "/ganhe-conosco", icon: Gift },
    ],
  },
];

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const acesso = useMeuAcesso();
  const visiveis = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => podeAcessar(i.url, acesso.data)) }))
    .filter((g) => g.items.length > 0);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-3">
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <BrandLogo className="h-5" />
            <p className="mt-0.5 truncate text-xs text-muted-foreground">AI Voice</p>
          </div>
        </div>
      </SidebarHeader>


      <SidebarContent>
        {visiveis.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = (item.activePaths ?? [item.url]).some(
                    (path) => pathname === path || pathname.startsWith(`${path}/`)
                  );
                  if (item.url === "/ganhe-conosco") {
                    return (
                      <SidebarMenuItem key={item.url} className="mt-2">
                        <SidebarMenuButton
                          asChild
                          tooltip={item.title}
                          className="h-auto rounded-xl border border-dashed border-success/50 bg-success/10 py-2.5 text-success hover:bg-success/15 hover:text-success data-[active=true]:bg-success/15 data-[active=true]:text-success"
                        >
                          <Link to={item.url} className="flex items-center gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-success text-success-foreground group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:w-4 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:text-success">
                              <item.icon className="h-4 w-4" />
                            </span>
                            <span className="flex min-w-0 flex-col leading-tight">
                              <span className="font-semibold">{item.title}</span>
                              <span className="truncate text-xs text-muted-foreground">
                                Fature com a rede de afiliado
                              </span>
                            </span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.title}
                        className="data-[active=true]:bg-sidebar-accent data-[active=true]:text-primary"
                      >
                        <Link to={item.url} className="flex items-center gap-3">
                          <item.icon className="h-4 w-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

    </Sidebar>
  );
}
