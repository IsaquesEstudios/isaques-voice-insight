import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { requireAcesso } from "./acesso-middleware";
import { podeAcessar } from "./equipe";

const RECUSA = "Você não tem permissão para acessar esta seção. Peça ao administrador da conta para liberar.";

/** Com mais de uma página, basta ter acesso a uma delas (função usada em várias telas). */
function conferir(paginas: string | readonly string[], context: { isOwner: boolean; memberPermissions: string[] | null }, recusa: string) {
  const acesso = { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] };
  if (!(typeof paginas === "string" ? [paginas] : paginas).some((p) => podeAcessar(p, acesso))) throw new Error(recusa);
}

/** Assinatura da conta + permissão do colaborador, conferidas no servidor. */
export function exigirPagina(paginas: string | readonly string[], recusa = RECUSA) {
  return createMiddleware({ type: "function" }).middleware([requireAcesso]).server(async ({ context, next }) => {
    conferir(paginas, context, recusa);
    return next();
  });
}

/** Só a permissão: para telas que continuam abertas sem assinatura (cobrança e afiliados). */
export function exigirPaginaSemAssinatura(pagina: string | readonly string[], recusa = RECUSA) {
  return createMiddleware({ type: "function" }).middleware([requireSupabaseAuth]).server(async ({ context, next }) => {
    conferir(pagina, context, recusa);
    return next();
  });
}

export const requirePublicacoes = exigirPagina("/instagram-publicar", "Você não tem permissão para publicar nas redes sociais.");
