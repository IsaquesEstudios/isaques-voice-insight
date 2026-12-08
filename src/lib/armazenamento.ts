// Regras de armazenamento por conta (valores definidos pelo dono do produto).
export const LIMITE_ARMAZENAMENTO_BYTES = 250 * 1024 * 1024;
export const PERCENTUAL_AVISO = 80;
export const DIAS_RETENCAO = 120;

export const MODOS_OTIMIZACAO = [
  {
    id: "midias",
    titulo: "Remover apenas imagens",
    descricao: `Imagens e demais arquivos com mais de ${DIAS_RETENCAO} dias são removidos. Os textos continuam.`,
  },
  {
    id: "textos",
    titulo: "Remover apenas textos",
    descricao: `Mensagens de texto com mais de ${DIAS_RETENCAO} dias são removidas. As imagens continuam.`,
  },
  {
    id: "tudo",
    titulo: "Remover textos e imagens",
    descricao: `Todas as mensagens com mais de ${DIAS_RETENCAO} dias são removidas.`,
  },
] as const;

export type ModoOtimizacao = (typeof MODOS_OTIMIZACAO)[number]["id"];
export const MODO_PADRAO: ModoOtimizacao = "midias";

export function normalizarModo(valor: unknown): ModoOtimizacao {
  return MODOS_OTIMIZACAO.some((m) => m.id === valor) ? (valor as ModoOtimizacao) : MODO_PADRAO;
}

/** Porcentagem usada do limite, de 0 a 100. */
export function percentualUso(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Math.min(100, (bytes / LIMITE_ARMAZENAMENTO_BYTES) * 100);
}

export function precisaAvisar(bytes: number): boolean {
  return percentualUso(bytes) >= PERCENTUAL_AVISO;
}

export function formatarTamanho(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  if (mb >= 1) return `${mb.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
  return `${(Math.max(0, bytes) / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} KB`;
}
