export type CanalAtendimento = "whatsapp" | "instagram" | "facebook";

/** Quantas conversas aguardam atendente em cada canal, para o botão de atendimento. */
export function contarPorCanal(itens: ReadonlyArray<{ canal: CanalAtendimento }>) {
  const total: { whatsapp: number; instagram: number; facebook?: number } = { whatsapp: 0, instagram: 0 };
  for (const item of itens) total[item.canal] = (total[item.canal] ?? 0) + 1;
  return total;
}

export function resumoPorCanal(total: { whatsapp: number; instagram: number; facebook?: number }) {
  return [total.whatsapp > 0 ? `${total.whatsapp} no WhatsApp` : "", total.instagram > 0 ? `${total.instagram} no Instagram` : "", (total.facebook ?? 0) > 0 ? `${total.facebook} no Facebook` : ""]
    .filter(Boolean).join(" e ");
}
