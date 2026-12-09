export type CanalAtendimento = "whatsapp" | "instagram";

/** Quantas conversas aguardam atendente em cada canal, para o botão de atendimento. */
export function contarPorCanal(itens: ReadonlyArray<{ canal: CanalAtendimento }>) {
  const total = { whatsapp: 0, instagram: 0 };
  for (const item of itens) total[item.canal] += 1;
  return total;
}

export function resumoPorCanal(total: { whatsapp: number; instagram: number }) {
  return [total.whatsapp > 0 ? `${total.whatsapp} no WhatsApp` : "", total.instagram > 0 ? `${total.instagram} no Instagram` : ""]
    .filter(Boolean).join(" e ");
}
