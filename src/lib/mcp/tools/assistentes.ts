import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listWhatsappAiAgents, saveWhatsappAiAgent } from "@/lib/whatsapp-ai.functions";
import { promptUnificado, TEMPERATURA_PADRAO } from "@/lib/assistente-config";
import { resposta, tentar } from "../apoio";

type Linha = Record<string, unknown> & { id: string };
const texto = (v: unknown) => (typeof v === "string" ? v : "");
const instrucoesDe = (a: Linha) => promptUnificado({ knowledge: texto(a["knowledge"]), quando_redirecionar: texto(a["quando_redirecionar"]), assuntos: a["assuntos"] });

async function carregar(): Promise<Linha[]> {
  return ((await listWhatsappAiAgents()) ?? []) as unknown as Linha[];
}

export const listarAssistentesTool = defineTool({
  name: "listar_assistentes",
  title: "Listar assistentes",
  description: "Lista os assistentes virtuais da conta com suas instruções, temperatura e opções. Use antes de configurar um assistente.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: () => tentar(async () => resposta({ assistentes: (await carregar()).map((a) => ({
    id: a.id, nome: a["name"], area: a["area"], instrucoes: instrucoesDe(a), temperatura: a["temperatura"] ?? TEMPERATURA_PADRAO,
    atendimentoAutomatico: a["auto_atender"] ?? true, assinarNome: a["assinar_nome"] ?? false,
  })) })),
});

export const configurarAssistenteTool = defineTool({
  name: "configurar_assistente",
  title: "Configurar assistente",
  description: "Altera um assistente virtual existente: instruções, temperatura (0 = respostas mais previsíveis, 1 = mais variadas), atendimento automático e nome no topo das respostas. Só muda os campos informados.",
  inputSchema: {
    id: z.string().uuid().describe("Identificador do assistente (veja listar_assistentes)."),
    nome: z.string().trim().min(2).max(80).optional().describe("Novo nome."),
    instrucoes: z.string().trim().min(1).max(60000).optional().describe("Novo texto completo das instruções (substitui o atual; até 60.000 caracteres)."),
    temperatura: z.number().min(0).max(1).optional().describe("Valor entre 0 e 1."),
    atendimentoAutomatico: z.boolean().optional().describe("false faz o assistente parar de responder sozinho."),
    assinarNome: z.boolean().optional().describe("Mostrar o nome do assistente no topo das respostas."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: ({ id, nome, instrucoes, temperatura, atendimentoAutomatico, assinarNome }) => tentar(async () => {
    if ([nome, instrucoes, temperatura, atendimentoAutomatico, assinarNome].every((v) => v === undefined)) throw new ToolError("Informe ao menos um campo para alterar.");
    const a = (await carregar()).find((x) => x.id === id);
    if (!a) throw new ToolError("Assistente não encontrado nesta conta. Confira o identificador em listar_assistentes.");
    await saveWhatsappAiAgent({ data: {
      id, name: nome ?? a["name"], area: a["area"], mission: texto(a["mission"]), tone: a["tone"], emojiUsage: a["emoji_usage"],
      responseLength: a["response_length"], language: a["language"] ?? "pt-BR", restrictions: texto(a["restrictions"]),
      // Sem texto novo, mantém o atual e deixa o salvamento reunir as partes antigas sem perder nada.
      ...(instrucoes !== undefined ? { knowledge: instrucoes, assuntos: [], quandoRedirecionar: "" }
        : { knowledge: texto(a["knowledge"]), assuntos: a["assuntos"] ?? [], quandoRedirecionar: texto(a["quando_redirecionar"]) }),
      temperatura: temperatura ?? a["temperatura"] ?? TEMPERATURA_PADRAO,
      captureFields: a["capture_fields"] ?? [], autoAtender: atendimentoAutomatico ?? a["auto_atender"] ?? true,
      assinarNome: assinarNome ?? a["assinar_nome"] ?? false,
      retornoAusencia: a["retorno_ausencia"] ?? false, retornoHoras: a["retorno_horas"] ?? [],
      notificarWhatsapp: a["notificar_whatsapp"] ?? false, notificarWhatsappNumeros: a["notificar_whatsapp_numeros"] ?? [],
      notificarEmail: a["notificar_email"] ?? false, notificarEmails: a["notificar_emails"] ?? [],
    } });
    return resposta({ ok: true, id, alterado: { nome, temperatura, atendimentoAutomatico, assinarNome, instrucoes: instrucoes !== undefined ? "atualizadas" : undefined } });
  }),
});
