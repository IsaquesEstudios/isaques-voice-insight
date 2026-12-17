import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { setWhatsappConversationTakeover } from "@/lib/whatsapp-ai.functions";
import { alternarIaContatoDirect as iaInstagram } from "@/lib/instagram-direct.functions";
import { alternarIaContatoDirect as iaFacebook } from "@/lib/facebook-direct.functions";
import { conversaFacebook, conversaInstagram, conversaWhatsapp } from "../conversas";
import { resposta, tentar } from "../apoio";

export default defineTool({
  name: "pausar_ou_reativar_ia",
  title: "Pausar ou reativar a IA",
  description: "Pausa a IA em uma conversa (atendimento humano) ou devolve a conversa para a IA.",
  inputSchema: {
    canal: z.enum(["whatsapp", "instagram", "facebook"]).describe("Canal da conversa."),
    contato: z.string().min(1).max(120).describe("Nome, usuário, telefone ou identificador do contato."),
    acao: z.enum(["pausar", "reativar"]).describe("pausar: a equipe assume; reativar: a IA volta a responder."),
    conta: z.string().max(100).optional().describe("Conta do Instagram ou Página, quando houver mais de uma."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: ({ canal, contato, acao, conta }) => tentar(async () => {
    const manual = acao === "pausar";
    let nome: string | null;
    if (canal === "whatsapp") {
      const c = await conversaWhatsapp(contato);
      await setWhatsappConversationTakeover({ data: { conversationId: c.id, manual } });
      nome = c.nome;
    } else if (canal === "instagram") {
      const { conta: c, conversa } = await conversaInstagram(contato, conta);
      await iaInstagram({ data: { pageId: c.pageId, igId: c.igId, igsid: conversa.clienteId, manual } });
      nome = conversa.usuario || conversa.nome;
    } else {
      const { conta: c, conversa } = await conversaFacebook(contato, conta);
      await iaFacebook({ data: { pageId: c.pageId, fbId: c.fbId, psid: conversa.clienteId, manual } });
      nome = conversa.nome;
    }
    return resposta({ ok: true, contato: nome ?? contato, ia: manual ? "pausada" : "ativa",
      ...(manual && canal !== "whatsapp" ? { observacao: "No Instagram e no Facebook a pausa dura no máximo 24 horas; depois a IA volta sozinha." } : {}) });
  }),
});
