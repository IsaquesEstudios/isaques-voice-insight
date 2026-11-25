import { AsyncLocalStorage } from "node:async_hooks";

type Ctx = { waitUntil?: (p: Promise<unknown>) => void };
export const contextoRequisicao = new AsyncLocalStorage<Ctx>();

/** Continua o trabalho depois da resposta HTTP (Cloudflare waitUntil). Sem ele, espera o fim. */
export async function emSegundoPlano(tarefa: Promise<unknown>): Promise<void> {
  const ctx = contextoRequisicao.getStore();
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(tarefa);
    return;
  }
  await tarefa;
}
