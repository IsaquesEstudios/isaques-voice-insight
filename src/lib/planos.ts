// Planos vendidos e regra de comissão do programa de afiliados.
export const PLANOS: Record<string, { nome: string; valor: number }> = {
  whatsapp_oficial_mensal: { nome: "Plano Omniasyn", valor: 250 },
};

export const PLANO_PADRAO = "whatsapp_oficial_mensal";
export const COMISSAO_AFILIADO = 0.15;

export function nomePlano(priceId: string | null | undefined) {
  return (priceId && PLANOS[priceId]?.nome) || priceId || "—";
}

export function valorPlano(priceId: string | null | undefined) {
  return (priceId && PLANOS[priceId]?.valor) || 0;
}

export const REF_STORAGE_KEY = "omniasyn_ref";

export const VALOR_NUMERO_EXTRA = 50;
export const VALOR_CONTA_INSTAGRAM_EXTRA = 50;
export const PRECOS_EXTRAS = { whatsapp: "omniasyn_whatsapp_extra_mensal", instagram: "omniasyn_instagram_extra_mensal" } as const;

/** Quantas contas do Instagram cada assinatura pode manter conectadas. */
export const LIMITE_INSTAGRAM = 1;

/** Quantos agentes de IA cada conta pode criar. */
export const LIMITE_AGENTES = 2;

export const RECURSOS_PLANO = [
  "1 número de WhatsApp (+ R$ 50 por número extra)",
  "1 Direct do Instagram (+R$ 50 por conta extra)",
  "Coexistência: WhatsApp Business no celular funcionando no sistema",
  "Backup semanal de mensagens",
  `${LIMITE_AGENTES} agentes de IA`,
  "Notificação de reunião com cliente por e-mail",
  "Métricas entregues por e-mail",
  "Métricas do Instagram",
];
