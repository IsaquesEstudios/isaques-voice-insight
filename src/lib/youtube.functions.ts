import { createServerFn } from "@tanstack/react-start";
import { exigirPagina } from "@/lib/permissao-middleware";
import { validaPeriodo } from "./redes-google-regras";

const validaId = (id: unknown) => {
  if (!/^[\w.-]{5,200}$/.test(String(id ?? ""))) throw new Error("Comentário não encontrado.");
  return String(id);
};

export const buscarMetricasYoutube = createServerFn({ method: "POST" }).middleware([exigirPagina("/youtube-metricas")]).inputValidator(validaPeriodo)
  .handler(async ({ data, context }) => (await import("./youtube.server")).metricasYoutube(String(context.userId), data.dias));

export const listarComentariosYoutube = createServerFn({ method: "POST" }).middleware([exigirPagina("/youtube-comentarios")])
  .inputValidator((i: { pagina?: string | null }) => ({ pagina: i?.pagina ? String(i.pagina).slice(0, 2000) : undefined }))
  .handler(async ({ data, context }) => (await import("./youtube.server")).comentariosYoutube(String(context.userId), data.pagina));

export const enviarRespostaYoutube = createServerFn({ method: "POST" }).middleware([exigirPagina("/youtube-comentarios")])
  .inputValidator((i: { id: string; texto: string }) => {
    const texto = String(i?.texto ?? "").trim();
    if (!texto) throw new Error("Escreva a resposta antes de enviar.");
    if (texto.length > 10_000) throw new Error("A resposta pode ter até 10.000 caracteres.");
    return { id: validaId(i?.id), texto };
  })
  .handler(async ({ data, context }) => (await import("./youtube.server")).responderComentarioYoutube(String(context.userId), data.id, data.texto));

export const sugerirRespostaYoutube = createServerFn({ method: "POST" }).middleware([exigirPagina("/youtube-comentarios")])
  .inputValidator((i: { id: string }) => ({ id: validaId(i?.id) }))
  .handler(async ({ data, context }) => {
    const { chaveGemini, sugerirResposta } = await import("./resposta-sugerida.server");
    const userId = String(context.userId), apiKey = await chaveGemini(userId);
    const c = await (await import("./youtube.server")).textoDoComentario(userId, data.id);
    return { texto: await sugerirResposta({ apiKey, tipo: "comentario", ...c }) };
  });
