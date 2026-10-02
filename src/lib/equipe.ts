// Módulos que o administrador pode liberar para cada colaborador.
export const MODULOS_EQUIPE = [
  { id: "whatsapp", nome: "WhatsApp / Conversas", paths: ["/whatsapp", "/whatsapp-numeros"] },
  { id: "disparos", nome: "Campanhas, Modelos e Disparos", paths: ["/campanhas", "/whatsapp-disparos", "/whatsapp-templates"] },
  { id: "atendente_ia", nome: "Assistentes / Atendente IA", paths: ["/assistentes", "/atendente-ia", "/whatsapp-assistentes"] },
  { id: "telefonia", nome: "Telefonia / Ligações", paths: ["/ligacao"] },
  { id: "reunioes", nome: "Reuniões", paths: ["/reunioes"] },
  { id: "afiliados", nome: "Ganhe conosco / Afiliados", paths: ["/ganhe-conosco"] },
  { id: "configuracoes", nome: "Configurações da conta", paths: ["/configuracoes"] },
] as const;

export type ModuloEquipe = (typeof MODULOS_EQUIPE)[number]["id"];

/** Páginas exclusivas do administrador. */
export const PATHS_SO_ADMIN = ["/equipe"];

export function podeAcessar(
  pathname: string,
  acesso: { isOwner: boolean; permissoes: string[] } | undefined,
): boolean {
  if (!acesso || acesso.isOwner) return true;
  const casa = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (PATHS_SO_ADMIN.some(casa)) return false;
  const modulo = MODULOS_EQUIPE.find((m) => m.paths.some(casa));
  if (!modulo) return true; // Dashboard e páginas gerais
  return acesso.permissoes.includes(modulo.id);
}
