// Planos vendidos e regra de comissão do programa de afiliados.
export const PLANOS: Record<string, { nome: string; valor: number }> = {
  whatsapp_oficial_mensal: { nome: "WhatsApp Oficial API", valor: 99.9 },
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
