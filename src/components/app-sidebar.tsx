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
  Video,
  Settings,
  Users,
  KeyRound,
  Send,
  CalendarDays,
  CreditCard,
  Mail,
  Instagram,
  MessageSquare,
  Layers3,
  Share2,
  Rocket,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/design-system/the-cozy-codex-533835";
import { useMeuAcesso } from "@/hooks/use-meu-acesso";
import { podeAcessar } from "@/lib/equipe";
import { cn } from "@/lib/utils";
import {
  alternarGrupo,
  estadoVisualMenu,
  grupoDaRota,
  itemEstaAtivo,
} from "@/components/app-sidebar-navigation";

type NavItem = {
  title: string;
  url: string;
  icon: LucideIcon | typeof WhatsappIcon;
  activePaths?: string[];
};

type NavGroup = {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
};

type AvisosNavegacao = {
  conversasPendentes: number;
  naoLidasInstagram: boolean;
  integracaoPendente: boolean;
  agenda: { novos: number; hoje: number };
};

const dashboardItem: NavItem = {
  title: "Dashboard",
  url: "/dashboard",
  icon: LayoutDashboard,
};

const groups: NavGroup[] = [
  {
    label: "Plataforma",
    icon: Layers3,
    items: [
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
  {
    label: "Redes sociais",
    icon: Share2,
    items: [
      {
        title: "WhatsApp",
        url: "/whatsapp",
        icon: WhatsappIcon,
        activePaths: [
          "/whatsapp",
          "/whatsapp-numeros",
          "/whatsapp-templates",
          "/whatsapp-disparos",
        ],
      },
      {
        title: "Instagram",
        url: "/instagram-direct",
        icon: Instagram,
        activePaths: ["/instagram-direct", "/instagram-metricas", "/instagram-configuracoes"],
      },
    ],
  },
  {
    label: "Gestão",
    icon: Users,
    items: [
      { title: "Equipe", url: "/equipe", icon: Users },
      { title: "Integrações", url: "/chaves-api", icon: KeyRound },
      { title: "Cobrança", url: "/cobranca", icon: CreditCard },
      // Oculto temporariamente: Ganhe conosco continua disponível pela rota.
    ],
  },
  {
    label: "Em breve",
    icon: Rocket,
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
    if (
      anterior.current !== undefined &&
      total &&
      total !== anterior.current &&
      !vendoAgora &&
      somMensagensAtivo()
    ) {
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
  const chave =
    ig.usuarioId && ig.conexao ? chaveLeiturasDirect(ig.usuarioId, ig.conexao.igId) : null;
  const consulta = useQuery({
    queryKey: ["instagram-direct", ig.conexao?.igId, "todos", ""],
    queryFn: () => {
      if (!ig.conexao) throw new Error("Instagram não conectado.");
      return listar({ data: { ...ig.conexao, filtro: "todos", busca: "" } });
    },
    enabled: ativo && Boolean(ig.conexao && ig.usuarioId),
    refetchInterval: (q) => (q.state.error ? 30_000 : INTERVALO_DIRECT_MS),
    staleTime: INTERVALO_DIRECT_MS,
  });
  const [naoLidas, setNaoLidas] = useState(false);

  useEffect(() => {
    if (!chave || !consulta.data) {
      setNaoLidas(false);
      return;
    }
    let atuais = {};
    try {
      atuais = lerLeiturasDirect(localStorage.getItem(chave));
    } catch {
      /* Armazenamento local indisponível. */
    }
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
      try {
        setNaoLidas(temNaoLidasDirect(lerLeiturasDirect(localStorage.getItem(chave))));
      } catch {
        setNaoLidas(false);
      }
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

function AvisosItem({ item, avisos }: { item: NavItem; avisos: AvisosNavegacao }) {
  const rede = item.url === "/whatsapp" ? "WhatsApp" : "Instagram";
  return (
    <>
      {(item.url === "/whatsapp" && avisos.conversasPendentes > 0) ||
      (item.url === "/instagram-direct" && avisos.naoLidasInstagram) ? (
        <span
          role="img"
          aria-label={`Mensagens não lidas no ${rede}`}
          title={`Mensagens não lidas no ${rede}`}
          className="ml-auto flex h-2.5 w-2.5 shrink-0 rounded-full bg-warning group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1"
        />
      ) : null}
      {item.url === "/chaves-api" && avisos.integracaoPendente ? (
        <span
          role="img"
          aria-label="Chave da API Gemini não configurada"
          title="Chave da API Gemini não configurada"
          className="ml-auto flex h-2.5 w-2.5 shrink-0 rounded-full bg-warning group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1"
        />
      ) : null}
      {item.url === "/agenda" && (avisos.agenda.novos > 0 || avisos.agenda.hoje > 0) ? (
        <span className="ml-auto flex gap-1 group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1">
          {avisos.agenda.novos > 0 ? (
            <span
              title="Novos agendamentos"
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground"
            >
              {avisos.agenda.novos > 99 ? "99+" : avisos.agenda.novos}
            </span>
          ) : null}
          {avisos.agenda.hoje > 0 ? (
            <span
              title="Reuniões hoje"
              className="flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-xs font-semibold text-warning-foreground"
            >
              {avisos.agenda.hoje}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

function AvisosGrupo({
  group,
  avisos,
  aberto,
  compacto,
}: {
  group: NavGroup;
  avisos: AvisosNavegacao;
  aberto: boolean;
  compacto: boolean;
}) {
  if (aberto && !compacto) return null;
  const avisoAmarelo = group.items.some(
    (item) =>
      (item.url === "/whatsapp" && avisos.conversasPendentes > 0) ||
      (item.url === "/instagram-direct" && avisos.naoLidasInstagram) ||
      (item.url === "/chaves-api" && avisos.integracaoPendente),
  );
  const novos = group.items.some((item) => item.url === "/agenda") ? avisos.agenda.novos : 0;
  const hoje = group.items.some((item) => item.url === "/agenda") ? avisos.agenda.hoje : 0;
  if (!avisoAmarelo && novos === 0 && hoje === 0) return null;

  return (
    <span
      className={cn("flex shrink-0 items-center gap-1", compacto && "absolute -right-1 -top-1")}
    >
      {novos > 0 ? (
        <span
          title="Novos agendamentos"
          className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground"
        >
          {novos > 99 ? "99+" : novos}
        </span>
      ) : null}
      {hoje > 0 ? (
        <span
          title="Reuniões hoje"
          className="flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-xs font-semibold text-warning-foreground"
        >
          {hoje}
        </span>
      ) : null}
      {avisoAmarelo ? (
        <span
          role="img"
          aria-label="Há avisos nesta seção"
          title="Há avisos nesta seção"
          className="h-2.5 w-2.5 rounded-full bg-warning"
        />
      ) : null}
    </span>
  );
}

function ItemMenu({
  item,
  pathname,
  avisos,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  avisos: AvisosNavegacao;
  onNavigate: () => void;
}) {
  const active = itemEstaAtivo(item, pathname);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.title}
        className="data-[active=true]:bg-sidebar-accent data-[active=true]:text-primary group-data-[collapsible=icon]:!overflow-visible"
      >
        <Link to={item.url} onClick={onNavigate} className="relative flex items-center gap-3">
          <item.icon className="h-4 w-4" />
          <span className="group-data-[collapsible=icon]:hidden">{item.title}</span>
          <AvisosItem item={item} avisos={avisos} />
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { open, toggleSidebar, isMobile, setOpenMobile } = useSidebar();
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
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => podeAcessar(item.url, acesso.data)),
    }))
    .filter((group) => group.items.length > 0);
  const avisos = { conversasPendentes, naoLidasInstagram, integracaoPendente, agenda };
  const grupoAtual = grupoDaRota(visiveis, pathname);
  const [grupoAberto, setGrupoAberto] = useState<string | null>(grupoAtual);
  const [mouseNoMenu, setMouseNoMenu] = useState(false);
  const [focoNoMenu, setFocoNoMenu] = useState(false);
  const { compacto, sobreposto } = estadoVisualMenu(open, mouseNoMenu || focoNoMenu, isMobile);

  useEffect(() => {
    setGrupoAberto(grupoAtual);
  }, [grupoAtual]);

  const aoNavegar = () => {
    if (isMobile) setOpenMobile(false);
  };
  const alternarFixacao = () => {
    setMouseNoMenu(false);
    setFocoNoMenu(false);
    toggleSidebar();
  };

  return (
    <Sidebar
      collapsible="icon"
      expandedOverlay={sobreposto}
      className="border-r border-sidebar-border"
      onMouseEnter={() => setMouseNoMenu(true)}
      onMouseLeave={() => setMouseNoMenu(false)}
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) setFocoNoMenu(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocoNoMenu(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && sobreposto) {
          setMouseNoMenu(false);
          setFocoNoMenu(false);
        }
      }}
    >
      <SidebarHeader className="border-b border-sidebar-border">
        {compacto ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={alternarFixacao}
                tooltip="Fixar menu aberto"
                aria-label="Fixar menu aberto"
                aria-pressed={open}
              >
                <ChevronRight className="h-4 w-4" />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          <div className="flex items-center justify-between gap-2 px-2 py-3">
            <div className="min-w-0">
              <BrandLogo className="h-5" />
              <p className="mt-0.5 truncate text-xs text-muted-foreground">AI Voice</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={alternarFixacao}
              aria-label={isMobile ? "Fechar menu" : open ? "Recolher menu" : "Fixar menu aberto"}
              title={isMobile ? "Fechar menu" : open ? "Recolher menu" : "Fixar menu aberto"}
              aria-pressed={!isMobile && open}
            >
              {open || isMobile ? (
                <ChevronLeft className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </Button>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="gap-1">
        {podeAcessar(dashboardItem.url, acesso.data) ? (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <ItemMenu
                  item={dashboardItem}
                  pathname={pathname}
                  avisos={avisos}
                  onNavigate={aoNavegar}
                />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}

        {visiveis.map((group, index) => {
          const aberto = grupoAberto === group.label;
          const ativo = grupoAtual === group.label;
          const contentId = `sidebar-group-${index}`;
          return (
            <Fragment key={group.label}>
              <SidebarSeparator className="mx-3 my-1 w-auto" />
              {compacto ? (
                <SidebarGroup>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <SidebarMenuButton
                            isActive={ativo}
                            tooltip={group.label}
                            aria-label={`Abrir seção ${group.label}`}
                            className="relative data-[active=true]:bg-sidebar-accent data-[active=true]:text-primary group-data-[collapsible=icon]:!overflow-visible"
                          >
                            <group.icon className="h-4 w-4" />
                            <AvisosGrupo group={group} avisos={avisos} aberto={aberto} compacto />
                          </SidebarMenuButton>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start" className="w-56">
                          <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
                          {group.items.map((item) => (
                            <DropdownMenuItem asChild key={item.url}>
                              <Link
                                to={item.url}
                                onClick={aoNavegar}
                                className={cn(
                                  "relative flex items-center gap-3",
                                  itemEstaAtivo(item, pathname) &&
                                    "bg-accent text-accent-foreground",
                                )}
                              >
                                <item.icon className="h-4 w-4" />
                                <span className="truncate">{item.title}</span>
                                <AvisosItem item={item} avisos={avisos} />
                              </Link>
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroup>
              ) : (
                <SidebarGroup>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        onClick={() => setGrupoAberto((atual) => alternarGrupo(atual, group.label))}
                        aria-expanded={aberto}
                        aria-controls={contentId}
                        className={cn("text-sidebar-foreground/80", ativo && "text-primary")}
                      >
                        <group.icon className="h-4 w-4" />
                        <span className="flex-1 truncate">{group.label}</span>
                        <AvisosGrupo
                          group={group}
                          avisos={avisos}
                          aberto={aberto}
                          compacto={false}
                        />
                        <ChevronDown
                          className={cn(
                            "ml-1 h-4 w-4 transition-transform",
                            aberto && "rotate-180",
                          )}
                        />
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                  {aberto ? (
                    <SidebarGroupContent id={contentId} role="region" aria-label={group.label}>
                      <SidebarMenuSub>
                        {group.items.map((item) => (
                          <ItemMenu
                            key={item.url}
                            item={item}
                            pathname={pathname}
                            avisos={avisos}
                            onNavigate={aoNavegar}
                          />
                        ))}
                      </SidebarMenuSub>
                    </SidebarGroupContent>
                  ) : null}
                </SidebarGroup>
              )}
            </Fragment>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="mt-auto border-t border-sidebar-border">
        <SidebarMenu>
          {podeAcessar("/configuracoes", acesso.data) ? (
            <ItemMenu
              item={{ title: "Configurações", url: "/configuracoes", icon: Settings }}
              pathname={pathname}
              avisos={avisos}
              onNavigate={aoNavegar}
            />
          ) : null}
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
