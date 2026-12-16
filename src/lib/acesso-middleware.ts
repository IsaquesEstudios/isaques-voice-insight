import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

/** Login + assinatura paga ou cortesia do dono da conta, conferidas no servidor a cada chamada. */
export const requireAcesso = createMiddleware({ type: "function" }).middleware([requireSupabaseAuth]).server(async ({ context, next }) => {
  const { exigirAcesso } = await import("./acesso.server");
  await exigirAcesso(context.userId);
  return next();
});
