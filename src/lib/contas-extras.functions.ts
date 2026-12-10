import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import type { CanalExtra } from "./contas-extras";
import type { StripeEnv } from "./stripe.server";

export const consultarLimitesContas = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { limitesContasDoDono } = await import("./contas-extras.server");
  return limitesContasDoDono(context.userId);
});
export const consultarPreviaExtra = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { canal: CanalExtra; environment: StripeEnv }) => {
    if (!["whatsapp", "instagram"].includes(data.canal) || !["sandbox", "live"].includes(data.environment)) throw new Error("Adicional inválido.");
    return data;
  }).handler(async ({ data, context }) => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode alterar a assinatura.");
    const { previaExtra } = await import("./contas-extras.server");
    return previaExtra(context.userId, data.environment, data.canal);
  });
export const contratarContaExtra = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((data: { token: string }) => {
    if (typeof data.token !== "string" || data.token.length > 20000) throw new Error("Confirmação inválida.");
    return data;
  }).handler(async ({ data, context }) => {
    if (!context.isPrincipal) throw new Error("Somente o titular pode alterar a assinatura.");
    const { confirmarExtra } = await import("./contas-extras.server");
    return confirmarExtra(context.userId, data.token);
  });