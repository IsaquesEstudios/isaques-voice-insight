export const EVENTO_LEITURA_DIRECT = "omniasyn:instagram-direct-lidas";

export type ConversaLeituraDirect = {
  id: string;
  msgs: ReadonlyArray<{ id?: string; de: "cliente" | "humano" | "ia" }>;
};

export type EstadoLeituraDirect = { entradaId: string; pendente: boolean };
export type LeiturasDirect = Record<string, EstadoLeituraDirect>;

export function chaveLeiturasDirect(usuarioId: string, igId: string) {
  return `omniasyn:instagram-lidas:${usuarioId}:${igId}`;
}

export function lerLeiturasDirect(valor: string | null): LeiturasDirect {
  try {
    const dados: unknown = JSON.parse(valor ?? "{}");
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) return {};
    return Object.fromEntries(Object.entries(dados).flatMap(([id, estado]) => {
      if (!estado || typeof estado !== "object" || Array.isArray(estado)) return [];
      const item = estado as Record<string, unknown>;
      if (typeof item.entradaId !== "string" || typeof item.pendente !== "boolean") return [];
      return [[id, { entradaId: item.entradaId, pendente: item.pendente }]];
    }));
  } catch {
    return {};
  }
}

function ultimaEntradaId(conversa: ConversaLeituraDirect) {
  for (let i = conversa.msgs.length - 1; i >= 0; i -= 1) {
    const mensagem = conversa.msgs[i];
    if (mensagem?.de === "cliente" && mensagem.id) return mensagem.id;
  }
  return "";
}

/** Atualiza o aviso sem perdê-lo se uma resposta automática chegar antes da abertura. */
export function atualizarLeiturasDirect(
  conversas: ReadonlyArray<ConversaLeituraDirect>,
  atual: LeiturasDirect,
): { leituras: LeiturasDirect; alterado: boolean } {
  let alterado = false;
  const leituras = { ...atual };
  for (const conversa of conversas) {
    const entradaId = ultimaEntradaId(conversa);
    const anterior = atual[conversa.id];
    if (!anterior) {
      leituras[conversa.id] = {
        entradaId,
        pendente: Boolean(entradaId) && conversa.msgs.at(-1)?.de === "cliente",
      };
      alterado = true;
    } else if (entradaId && entradaId !== anterior.entradaId) {
      leituras[conversa.id] = { entradaId, pendente: true };
      alterado = true;
    }
  }
  return { leituras, alterado };
}

export function marcarConversaLidaNasLeituras(
  conversa: ConversaLeituraDirect,
  atual: LeiturasDirect,
): { leituras: LeiturasDirect; alterado: boolean } {
  const anterior = atual[conversa.id];
  const entradaId = ultimaEntradaId(conversa) || anterior?.entradaId || "";
  if (anterior && anterior.entradaId === entradaId && !anterior.pendente) {
    return { leituras: atual, alterado: false };
  }
  return {
    leituras: { ...atual, [conversa.id]: { entradaId, pendente: false } },
    alterado: true,
  };
}

export function temNaoLidasDirect(leituras: LeiturasDirect) {
  return Object.values(leituras).some((estado) => estado.pendente);
}

export function salvarLeiturasDirect(chave: string, leituras: LeiturasDirect) {
  try {
    localStorage.setItem(chave, JSON.stringify(leituras));
    window.dispatchEvent(new CustomEvent(EVENTO_LEITURA_DIRECT, { detail: chave }));
    return true;
  } catch {
    return false;
  }
}

/** Abrir ou excluir no painel limpa o aviso local; nenhum dado é alterado na Meta. */
export function marcarConversaDirectLida(chave: string, conversa: ConversaLeituraDirect) {
  let atual: LeiturasDirect = {};
  try { atual = lerLeiturasDirect(localStorage.getItem(chave)); } catch { /* Armazenamento local indisponível. */ }
  const resultado = marcarConversaLidaNasLeituras(conversa, atual);
  return resultado.alterado ? salvarLeiturasDirect(chave, resultado.leituras) : true;
}
