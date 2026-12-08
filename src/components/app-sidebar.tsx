import { Fragment, useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { contarNaoLidasPorNumero } from "@/lib/whatsapp-nao-lidas.functions";
import { listarDirectInstagram } from "@/lib/instagram.functions";
import { useInstagram } from "@/lib/instagram-conexao";
import { INTERVALO_DIRECT_MS } from "@/lib/instagram-direct-erros";
import {
  atualizarLeiturasDirect,
  chaveLeiturasDirect,
  EVENTO_LEITURA_DIRECT,
  lerLeiturasDirect,
  salvarLeiturasDirect,
  temNaoLidasDirect,
} from "@/lib/instagram-direct-leitura";
import { avisosAgenda } from "@/lib/agenda.functions";
import { getGeminiCredentialStatus } from "@/lib/whatsapp-ai.functions";
import { conversaAbertaWhatsapp } from "@/lib/whatsapp-ativo";
import somNotificacao from "@/assets/notificacao.mp3.asset.json";
import { somMensagensAtivo } from "@/lib/preferencias-notificacao";
import type { LucideIcon } from "lucide-react";
import { WhatsappIcon } from "@/components/whatsapp/whatsapp-navegacao";
import {
  Contact,
  LayoutDashboard,
  Bot,
  PhoneCall,
  Headphones,
  Megaphone,
  Video,
  Settings,
  MessageCircle,
  Users,
  KeyRound,
  Send,
  Gift,
  CalendarDays,
  CreditCard,
  Mail,
  Instagram,
  MessageSquare,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";


type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon | typeof WhatsappIcon;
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
      { title: "Agenda", url: "/agenda", icon: CalendarDays },
      { title: "Leads", url: "/leads", icon: Contact },
      { title: "E-mails", url: "/emails", icon: Mail },
      {
        title: "Assistentes Virtuais",
        url: "/assistentes",
        icon: Bot,
        activePaths: ["/assistentes"],
      },
    ],
  },
  // Oculto temporariamente do menu (páginas continuam existindo).
  // {
  //   label: "Ligação",
  //   items: [
  //     { title: "Ligação", url: "/ligacao", icon: PhoneCall },
  //     { title: "Recepcionista", url: "/atendente-ia", icon: Headphones },
  //     { title: "Campanhas", url: "/campanhas", icon: Megaphone },
  //   ],
  // },
  {
    label: "Redes sociais",
    items: [
      {
        title: "WhatsApp",
        url: "/whatsapp",
        icon: WhatsappIcon,
        activePaths: ["/whatsapp", "/whatsapp-numeros", "/whatsapp-templates", "/whatsapp-disparos"],
      },
      { title: "Instagram", url: "/instagram-direct", icon: Instagram, activePaths: ["/instagram-direct", "/instagram-metricas", "/instagram-configuracoes"] },
    ],
  },
  {
    label: "Gestão",
    items: [
      { title: "Equipe", url: "/equipe", icon: Users },
      { title: "Integrações", url: "/chaves-api", icon: KeyRound },
      { title: "Cobrança", url: "/cobranca", icon: CreditCard },
      // Oculto temporariamente: { title: "Ganhe conosco", url: "/ganhe-conosco", icon: Gift },
    ],
  },
  {
    label: "Em breve",
    items: [
      { title: "Reunião em vídeo", url: "/reunioes", icon: Video },
      { title: "Comentários", url: "/instagram-comentarios", icon: MessageSquare },
      { title: "Publicar", url: "/instagram-publicar", icon: Send },
    ],
  },
];

function useNaoLidasWhatsapp(ativo: boolean) {
  const contar = useServerFn(contarNaoLidasPorNumero);
  const consulta = useQuery({
    queryKey: ["whatsapp-nao-lidas"],
    queryFn: () => contar(),
    refetchInterval: 6_000,
    enabled: ativo,
  });
  // Toca o som sempre que chega uma mensagem nova, mesmo com a conversa aberta.
  const anterior = useRef<string | null | undefined>(undefined);
  const total = consulta.data ? consulta.data.ultimaEntrada : undefined;
  useEffect(() => {
    if (total === undefined) return;
    const vendoAgora =
      consulta.data?.ultimaEntradaConversa === conversaAbertaWhatsapp.id &&
      document.visibilityState === "visible" &&
      document.hasFocus();
    if (anterior.current !== undefined && total && total !== anterior.current && !vendoAgora && somMensagensAtivo()) {
      const audio = new Audio(somNotificacao.url);
      audio.volume = 0.7;
      audio.play().catch(() => {});
    }
    anterior.current = total;
  }, [total]);
  const pendentes = consulta.data?.totalConversas ?? 0;
  // Mostra o número de conversas pendentes no título da aba.
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  useEffect(() => {
    const aplicar = () => {
      const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
      const novo = pendentes > 0 ? `(${pendentes > 99 ? "99+" : pendentes}) ${base}` : base;
      if (document.title !== novo) document.title = novo;
    };
    aplicar();
    const t = setTimeout(aplicar, 300);
    return () => clearTimeout(t);
  }, [pendentes, pathname]);
  return pendentes;
}

function useNaoLidasInstagram(ativo: boolean) {
  const ig = useInstagram();
  const listar = useServerFn(listarDirectInstagram);
  const chave = ig.usuarioId && ig.conexao ? chaveLeiturasDirect(ig.usuarioId, ig.conexao.igId) : null;
  const consulta = useQuery({
    queryKey: ["instagram-direct", ig.conexao?.igId, "todos", ""],
    queryFn: () => {
      if (!ig.conexao) throw new Error("Instagram não conectado.");
      return listar({ data: { ...ig.conexao, filtro: "todos", busca: "" } });
    },
    enabled: ativo && Boolean(ig.conexao && ig.usuarioId),
    refetchInterval: (q) => q.state.error ? 30_000 : INTERVALO_DIRECT_MS,
    staleTime: INTERVALO_DIRECT_MS,
  });
  const [naoLidas, setNaoLidas] = useState(false);

  useEffect(() => {
    if (!chave || !consulta.data) {
      setNaoLidas(false);
      return;
    }
    let atuais = {};
    try { atuais = lerLeiturasDirect(localStorage.getItem(chave)); } catch { /* Armazenamento local indisponível. */ }
    const resultado = atualizarLeiturasDirect(consulta.data, atuais);
    if (resultado.alterado) salvarLeiturasDirect(chave, resultado.leituras);
    setNaoLidas(temNaoLidasDirect(resultado.leituras));
  }, [chave, consulta.data]);

  useEffect(() => {
    if (!chave) {
      setNaoLidas(false);
      return;
    }
    const atualizar = () => {
      try { setNaoLidas(temNaoLidasDirect(lerLeiturasDirect(localStorage.getItem(chave)))); }
      catch { setNaoLidas(false); }
    };
    const eventoLocal = (evento: Event) => {
      if ((evento as CustomEvent<string>).detail === chave) atualizar();
    };
    const eventoStorage = (evento: StorageEvent) => {
      if (evento.key === chave) atualizar();
    };
    atualizar();
    window.addEventListener(EVENTO_LEITURA_DIRECT, eventoLocal);
    window.addEventListener("storage", eventoStorage);
    return () => {
      window.removeEventListener(EVENTO_LEITURA_DIRECT, eventoLocal);
      window.removeEventListener("storage", eventoStorage);
    };
  }, [chave]);

  return naoLidas;
}

function useAvisosAgenda(ativo: boolean) {
  const buscar = useServerFn(avisosAgenda);
  const consulta = useQuery({
    queryKey: ["agenda-avisos"],
    queryFn: () => {
      const ini = new Date();
      ini.setHours(0, 0, 0, 0);
      const fim = new Date(ini);
      fim.setDate(fim.getDate() + 1);
      return buscar({ data: { inicioHoje: ini.toISOString(), fimHoje: fim.toISOString() } });
    },
    refetchInterval: 30_000,
    enabled: ativo,
  });
  return consulta.data ?? { novos: 0, hoje: 0 };
}

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { open, toggleSidebar } = useSidebar();
  const acesso = useMeuAcesso();
  const conversasPendentes = useNaoLidasWhatsapp(
    !!acesso.data && podeAcessar("/whatsapp", acesso.data),
  );
  const naoLidasInstagram = useNaoLidasInstagram(
    !!acesso.data && podeAcessar("/instagram-direct", acesso.data),
  );
  const agenda = useAvisosAgenda(!!acesso.data && podeAcessar("/agenda", acesso.data));
  const geminiStatusFn = useServerFn(getGeminiCredentialStatus);
  const geminiStatus = useQuery({
    queryKey: ["gemini-credential-status"],
    queryFn: () => geminiStatusFn(),
    enabled: !!acesso.data && podeAcessar("/chaves-api", acesso.data),
    staleTime: 60_000,
  });
  const integracaoPendente = geminiStatus.data ? !geminiStatus.data.configured : false;
  const visiveis = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => podeAcessar(i.url, acesso.data)) }))
    .filter((g) => g.items.length > 0);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-3 px-2 py-3">
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <BrandLogo className="h-5" />
            <p className="mt-0.5 truncate text-xs text-muted-foreground">AI Voice</p>
          </div>
        </div>
      </SidebarHeader>


      <SidebarContent>
        {visiveis.map((group, index) => (
          <Fragment key={group.label}>
            {index > 0 ? (
              <div
                aria-hidden
                className="mx-3 my-1 h-px shrink-0 rounded-full bg-sidebar-border"
              />
            ) : null}
            <SidebarGroup>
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
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-success text-success-foreground group-data-[collapsible=icon]:h-5 group-data-[collapsible=icon]:w-5 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:text-success">
                              <item.icon className="h-4 w-4 group-data-[collapsible=icon]:h-5 group-data-[collapsible=icon]:w-5" />

                            </span>
                            <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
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
                        className="data-[active=true]:bg-sidebar-accent data-[active=true]:text-primary group-data-[collapsible=icon]:!overflow-visible"
                      >
                        <Link to={item.url} className="relative flex items-center gap-3">
                          <item.icon className="h-4 w-4" />
                          <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
                          {((item.url === "/whatsapp" && conversasPendentes > 0) || (item.url === "/instagram-direct" && naoLidasInstagram)) ? (
                            <span
                              role="img"
                              aria-label={`Mensagens não lidas no ${item.url === "/whatsapp" ? "WhatsApp" : "Instagram"}`}
                              title={`Mensagens não lidas no ${item.url === "/whatsapp" ? "WhatsApp" : "Instagram"}`}
                              className="ml-auto flex h-2.5 w-2.5 shrink-0 rounded-full bg-warning group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1"
                            />
                          ) : null}
                          {item.url === "/chaves-api" && integracaoPendente ? (
                            <span
                              title="Chave da API Gemini não configurada"
                              className="ml-auto flex h-2.5 w-2.5 shrink-0 rounded-full bg-warning group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1"
                            />
                          ) : null}
                          {item.url === "/agenda" && (agenda.novos > 0 || agenda.hoje > 0) ? (
                            <span className="ml-auto flex gap-1 group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1">
                              {agenda.novos > 0 ? (
                                <span title="Novos agendamentos" className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:text-[9px]">
                                  {agenda.novos > 99 ? "99+" : agenda.novos}
                                </span>
                              ) : null}
                              {agenda.hoje > 0 ? (
                                <span title="Reuniões hoje" className="flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-[11px] font-semibold text-warning-foreground group-data-[collapsible=icon]:h-4 group-data-[collapsible=icon]:min-w-4 group-data-[collapsible=icon]:text-[9px]">
                                  {agenda.hoje}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
            </SidebarGroup>
          </Fragment>
        ))}
      </SidebarContent>
      <SidebarFooter className="mt-auto border-t border-sidebar-border">
        <SidebarMenu>
          {podeAcessar("/configuracoes", acesso.data) ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={pathname === "/configuracoes"}
                tooltip="Configurações"
                className="data-[active=true]:bg-sidebar-accent data-[active=true]:text-primary"
              >
                <Link to="/configuracoes" className="flex items-center gap-3">
                  <Settings className="h-4 w-4" />
                  <span className="group-data-[collapsible=icon]:hidden">Configurações</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={toggleSidebar}
              tooltip={open ? "Recolher menu" : "Abrir menu"}
              className="text-foreground hover:text-foreground"
            >
              {open ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <span className="group-data-[collapsible=icon]:hidden">Recolher menu</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

    </Sidebar>
  );
}
