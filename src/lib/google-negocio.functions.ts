import { createServerFn } from "@tanstack/react-start";
import { exigirPagina } from "@/lib/permissao-middleware";
import { validaPeriodo } from "./redes-google-regras";

const validaId = (id: unknown) => {
  if (!/^[\w-]{5,300}$/.test(String(id ?? ""))) throw new Error("Avaliação não encontrada.");
  return String(id);
};

export const buscarMetricasNegocio = createServerFn({ method: "POST" }).middleware([exigirPagina("/google-negocio-metricas")]).inputValidator(validaPeriodo)
  .handler(async ({ data, context }) => (await import("./google-negocio.server")).metricasNegocio(String(context.userId), data.dias));

export const listarAvaliacoes = createServerFn({ method: "POST" }).middleware([exigirPagina("/google-negocio-avaliacoes")])
  .inputValidator((i: { pagina?: string | null }) => ({ pagina: i?.pagina ? String(i.pagina).slice(0, 2000) : undefined }))
  .handler(async ({ data, context }) => (await import("./google-negocio.server")).avaliacoesNegocio(String(context.userId), data.pagina));

export const enviarRespostaAvaliacao = createServerFn({ method: "POST" }).middleware([exigirPagina("/google-negocio-avaliacoes")])
  .inputValidator((i: { id: string; texto: string }) => {
    const texto = String(i?.texto ?? "").trim();
    if (!texto) throw new Error("Escreva a resposta antes de enviar.");
    if (new TextEncoder().encode(texto).length > 4096) throw new Error("A resposta está longa demais para o Google. Reduza o texto.");
    return { id: validaId(i?.id), texto };
  })
  .handler(async ({ data, context }) => (await import("./google-negocio.server")).responderAvaliacao(String(context.userId), data.id, data.texto));

export const sugerirRespostaAvaliacao = createServerFn({ method: "POST" }).middleware([exigirPagina("/google-negocio-avaliacoes")])
  .inputValidator((i: { id: string }) => ({ id: validaId(i?.id) }))
  .handler(async ({ data, context }) => {
    const { chaveGemini, sugerirResposta } = await import("./resposta-sugerida.server");
    const userId = String(context.userId), apiKey = await chaveGemini(userId);
    const a = await (await import("./google-negocio.server")).textoDaAvaliacao(userId, data.id);
    return { texto: await sugerirResposta({ apiKey, tipo: "avaliacao", ...a }) };
  });

export const buscarLinkAvaliacao = createServerFn({ method: "POST" }).middleware([exigirPagina(["/google-negocio-configuracoes", "/google-negocio-avaliacoes"])])
  .handler(async ({ context }) => (await import("./google-negocio.server")).linkAvaliacao(String(context.userId)));
