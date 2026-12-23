import { createMiddleware } from "@tanstack/react-start";
import { requireAcesso } from "./acesso-middleware";
import { podeAcessar } from "./equipe";

/** Acesso à conta + permissão do colaborador para a página, conferidos no servidor. */
function exigirPagina(path: string, recusa: string) {
  return createMiddleware({ type: "function" }).middleware([requireAcesso]).server(async ({ context, next }) => {
    if (!podeAcessar(path, { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] })) throw new Error(recusa);
    return next();
  });
}
export const requirePublicacoes = exigirPagina("/instagram-publicar", "Você não tem permissão para publicar nas redes sociais.");
