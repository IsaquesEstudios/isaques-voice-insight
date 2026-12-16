import { createMiddleware } from "@tanstack/react-start";
import { requireAcesso } from "./acesso-middleware";
import { podeAcessar } from "./equipe";

function permissao(path: string) {
  return createMiddleware({ type: "function" }).middleware([requireAcesso]).server(async ({ context, next }) => {
    if (!podeAcessar(path, { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] })) throw new Error("Você não tem permissão para acessar esta seção do Facebook.");
    return next();
  });
}
export const requireFacebook = permissao("/facebook-messenger");
export const requireFacebookConfig = permissao("/facebook-configuracoes");
export const requireFacebookMetricas = permissao("/facebook-metricas");
export const requireFacebookStatus = createMiddleware({ type: "function" }).middleware([requireAcesso]).server(async ({ context, next }) => {
  const acesso = { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] };
  if (!["/facebook-messenger", "/facebook-configuracoes", "/facebook-metricas"].some((p) => podeAcessar(p, acesso))) throw new Error("Você não tem permissão para acessar o Facebook.");
  return next();
});
