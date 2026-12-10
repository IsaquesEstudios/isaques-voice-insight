import { z } from "zod";
export { correspondeDirect, pausaDirectAtiva, atendenteEncerramento, mensagemEncerramento } from "./instagram-direct-regras";
export const paginaFacebook = z.object({ pageId: z.string().regex(/^\d+$/).max(100), fbId: z.string().regex(/^\d+$/).max(100) }).refine((p) => p.pageId === p.fbId, "Página inválida.");
export function janelaMessenger(ultima: string | null, agora = Date.now()) { const t = Date.parse(ultima ?? ""); return Number.isFinite(t) && t <= agora && agora - t < 24 * 60 * 60 * 1000; }
