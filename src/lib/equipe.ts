type PaginaEquipe = { id: string; nome: string; paths: readonly string[] };
type SecaoEquipe = { id: string; nome: string; paginas: readonly PaginaEquipe[] };

// Seções do menu e páginas que o administrador pode liberar para cada colaborador.
export const SECOES_EQUIPE: readonly SecaoEquipe[] = [
  {
    id: "ligacao",
    nome: "Ligação",
    paginas: [
      { id: "ligacao.ligacao", nome: "Ligação", paths: ["/ligacao"] },
      { id: "ligacao.recepcionista", nome: "Recepcionista", paths: ["/atendente-ia"] },
      { id: "ligacao.audio", nome: "IA de áudio", paths: ["/ia-audio"] },
      { id: "ligacao.numeros", nome: "Números", paths: ["/ligacao-numeros"] },
      { id: "ligacao.historico", nome: "Histórico de ligações", paths: ["/ligacao-historico"] },
      { id: "ligacao.campanhas", nome: "Campanhas", paths: ["/campanhas"] },
    ],
  },
  {
    id: "whatsapp",
    nome: "WhatsApp",
    paginas: [
      { id: "whatsapp.numeros", nome: "Números de WhatsApp", paths: ["/whatsapp-numeros"] },
      { id: "whatsapp.modelos", nome: "Modelos", paths: ["/whatsapp-templates"] },
      { id: "whatsapp.disparos", nome: "Disparos", paths: ["/whatsapp-disparos"] },
      { id: "whatsapp.grupos", nome: "Grupos", paths: ["/whatsapp-grupos"] },
      { id: "whatsapp.conversas", nome: "Conversas", paths: ["/whatsapp"] },
      { id: "whatsapp.fluxos", nome: "Fluxos", paths: ["/whatsapp-fluxos"] },
    ],
  },
  {
    id: "instagram",
    nome: "Instagram",
    paginas: [
      { id: "instagram.direct", nome: "Direct do Instagram", paths: ["/instagram-direct"] },
      { id: "instagram.publicar", nome: "Publicações do Instagram", paths: ["/instagram-publicar"] },
      { id: "instagram.metricas", nome: "Métricas do Instagram", paths: ["/instagram-metricas"] },
      { id: "instagram.configuracoes", nome: "Configurações do Instagram", paths: ["/instagram-configuracoes"] },
    ],
  },
  { id: "facebook", nome: "Facebook", paginas: [
    { id: "facebook.messenger", nome: "Messenger do Facebook", paths: ["/facebook-messenger"] },
    { id: "facebook.metricas", nome: "Métricas do Facebook", paths: ["/facebook-metricas"] },
    { id: "facebook.configuracoes", nome: "Configurações do Facebook", paths: ["/facebook-configuracoes"] },
  ] },
  { id: "youtube", nome: "YouTube", paginas: [
    { id: "youtube.metricas", nome: "Métricas do YouTube", paths: ["/youtube-metricas"] },
    { id: "youtube.comentarios", nome: "Comentários do YouTube", paths: ["/youtube-comentarios"] },
    { id: "youtube.publicar", nome: "Publicações do YouTube", paths: ["/youtube-publicar"] },
    { id: "youtube.configuracoes", nome: "Configurações do YouTube", paths: ["/youtube-configuracoes"] },
  ] },
  { id: "google_negocio", nome: "Google Meu Negócio", paginas: [
    { id: "google_negocio.metricas", nome: "Métricas do Google Meu Negócio", paths: ["/google-negocio-metricas"] },
    { id: "google_negocio.avaliacoes", nome: "Avaliações do Google Meu Negócio", paths: ["/google-negocio-avaliacoes"] },
    { id: "google_negocio.publicar", nome: "Publicações do Google Meu Negócio", paths: ["/google-negocio-publicar"] },
    { id: "google_negocio.configuracoes", nome: "Configurações do Google Meu Negócio", paths: ["/google-negocio-configuracoes"] },
  ] },
  {
    id: "outros",
    nome: "Gestão",
    paginas: [
      { id: "outros.leads", nome: "Leads", paths: ["/leads"] },
      { id: "outros.agenda", nome: "Agenda", paths: ["/agenda"] },
      { id: "outros.assistentes", nome: "Assistentes Virtuais", paths: ["/assistentes", "/whatsapp-assistentes"] },
      { id: "outros.afiliados", nome: "Ganhe conosco", paths: ["/ganhe-conosco"] },
      { id: "outros.api", nome: "API", paths: ["/chaves-api"] },
      { id: "outros.cobranca", nome: "Cobrança", paths: ["/cobranca"] },
      { id: "outros.emails", nome: "E-mails", paths: ["/emails"] },
      { id: "outros.configuracoes", nome: "Configurações", paths: ["/configuracoes"] },
    ],
  },
  {
    id: "embreve",
    nome: "Em breve",
    paginas: [
      { id: "embreve.reunioes", nome: "Reunião em vídeo", paths: ["/reunioes"] },
      { id: "embreve.comentarios", nome: "Comentários do Instagram", paths: ["/instagram-comentarios"] },
      { id: "embreve.anuncios", nome: "Anúncios Meta", paths: ["/meta-metricas", "/meta-origem", "/meta-publicos", "/meta-campanhas"] },
    ],
  },
];

export const PAGINAS_EQUIPE: PaginaEquipe[] = SECOES_EQUIPE.flatMap((s) => [...s.paginas]);

/** Conversão das permissões antigas (por grupo) para páginas. */
const LEGADO: Record<string, string[]> = {
  "embreve.direct": ["instagram.direct"],
  "embreve.metricas": ["instagram.metricas", "instagram.configuracoes"],
  // Publicar saiu de Em breve e virou Publicações do Instagram: mantém quem já tinha acesso.
  "embreve.publicar": ["instagram.publicar"],
  whatsapp: ["whatsapp.conversas", "whatsapp.numeros"],
  disparos: ["ligacao.campanhas", "whatsapp.disparos", "whatsapp.modelos"],
  atendente_ia: ["outros.assistentes", "ligacao.recepcionista"],
  telefonia: ["ligacao.ligacao"],
  reunioes: ["embreve.reunioes"],
  // A reunião em vídeo saiu da seção Gestão e foi para Em breve: libera para quem já tinha.
  "outros.reunioes": ["embreve.reunioes"],
  afiliados: ["outros.afiliados"],
  configuracoes: ["outros.configuracoes", "outros.api", "outros.emails"],
};

/** Permissão especial: colaborador com poderes gerais na conta. */
export const PERM_ADMIN = "admin";

export function normalizarPermissoes(lista: readonly string[]): string[] {
  const validas = new Set<string>(PAGINAS_EQUIPE.map((p) => p.id));
  const out = new Set<string>();
  for (const p of lista) {
    if (p === PERM_ADMIN) { out.add(p); continue; }
    if (validas.has(p)) out.add(p);
    else for (const n of LEGADO[p] ?? []) out.add(n);
  }
  return [...out];
}

/** Páginas exclusivas do administrador. */
export const PATHS_SO_ADMIN = ["/equipe"];

export function podeAcessar(
  pathname: string,
  acesso: { isOwner: boolean; permissoes: string[] } | undefined,
): boolean {
  if (!acesso) return false; // Só libera depois de conferir as permissões.
  if (acesso.isOwner) return true;
  const casa = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (PATHS_SO_ADMIN.some(casa)) return false;
  const pagina = PAGINAS_EQUIPE.find((m) => m.paths.some((p) => pathname === p));
  if (!pagina) return true; // Dashboard e páginas gerais
  return normalizarPermissoes(acesso.permissoes).includes(pagina.id);
}
