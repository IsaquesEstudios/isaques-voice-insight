import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { enviarMensagemWhatsapp, listarMensagensWhatsapp } from "@/lib/whatsapp.functions";
import { listarTemplatesWhatsapp } from "@/lib/whatsapp-templates.functions";
import { enviarDirectInstagram } from "@/lib/instagram.functions";
import { enviarDirectFacebook } from "@/lib/facebook.functions";
import { conversaFacebook, conversaInstagram, conversaWhatsapp, exigirTexto } from "../conversas";
import { dentroDaJanela, resposta, tentar } from "../apoio";

/** Fora das 24h o WhatsApp só aceita modelo aprovado: explica e diz quais modelos existem. */
async function avisoJanelaWhatsapp(nome: string, numeroId: string | null, ultima: string | null): Promise<string> {
  const quando = ultima ? `a última mensagem dele foi em ${new Date(ultima).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "ele ainda não enviou nenhuma mensagem recente";
  const inicio = `Não enviei a mensagem para ${nome}: a janela de 24 horas do WhatsApp está fechada (${quando}). Fora dela a Meta só aceita um modelo de mensagem aprovado.`;
  try {
    const modelos = (await listarTemplatesWhatsapp({ data: numeroId ? { phoneNumberId: numeroId } : {} })).filter((m) => m.status === "APPROVED");
    if (!modelos.length) return `${inicio} A conta não tem nenhum modelo aprovado: crie um em WhatsApp → Modelos no painel e aguarde a aprovação da Meta.`;
    return `${inicio} Modelos aprovados nesta conta: ${modelos.slice(0, 15).map((m) => m.name).join(", ")}. O envio de modelo é feito em WhatsApp → Disparos no painel.`;
  } catch {
    return `${inicio} Não consegui consultar os modelos agora; confira em WhatsApp → Modelos no painel.`;
  }
}

export default defineTool({
  name: "enviar_mensagem",
  title: "Enviar mensagem",
  description: "Envia uma mensagem de texto para um contato pelo WhatsApp, Direct do Instagram ou Messenger do Facebook. Só funciona com quem já conversou com a conta e dentro da janela de 24 horas da Meta; quando não é possível, devolve o motivo exato. O envio pausa a IA nessa conversa.",
  inputSchema: {
    canal: z.enum(["whatsapp", "instagram", "facebook"]).describe("Canal do envio."),
    destinatario: z.string().min(1).max(120).describe("Nome, usuário, telefone ou identificador do contato."),
    mensagem: z.string().trim().min(1).max(4096).describe("Texto da mensagem."),
    conta: z.string().max(100).optional().describe("Conta do Instagram ou Página, quando houver mais de uma."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: ({ canal, destinatario, mensagem, conta }) => tentar(async () => {
    if (canal === "whatsapp") {
      const c = await conversaWhatsapp(destinatario);
      const { itens } = await listarMensagensWhatsapp({ data: { conversaId: c.id, marcarLida: false } });
      const ultima = [...itens].reverse().find((m) => m.direcao === "entrada")?.criado_em ?? null;
      if (!dentroDaJanela(ultima)) throw new ToolError(await avisoJanelaWhatsapp(c.nome ?? destinatario, c.numeroId, ultima));
      await enviarMensagemWhatsapp({ data: { conversaId: c.id, texto: mensagem } });
      return resposta({ enviado: true, canal, para: c.nome ?? destinatario, telefone: c.telefone,
        observacao: "A Meta aceitou o envio. A entrega final é confirmada depois; use ler_conversa para conferir se houve falha. A IA ficou pausada nesta conversa." });
    }
    exigirTexto(mensagem, 1000, canal === "instagram" ? "Direct do Instagram" : "Messenger");
    if (canal === "instagram") {
      const { conta: c, conversa } = await conversaInstagram(destinatario, conta);
      if (!dentroDaJanela(conversa.ultimaClienteEm)) {
        throw new ToolError(`Não enviei a mensagem para ${conversa.usuario || conversa.nome}: a Meta só permite responder no Direct até 24 horas depois da última mensagem do contato${conversa.ultimaClienteEm ? ` (a dele foi em ${new Date(conversa.ultimaClienteEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })})` : ""}. É preciso aguardar ele escrever de novo.`);
      }
      await enviarDirectInstagram({ data: { pageId: c.pageId, igId: c.igId, recipientId: conversa.clienteId, texto: mensagem } });
      return resposta({ enviado: true, canal, conta: `@${c.username}`, para: conversa.usuario || conversa.nome });
    }
    const { conta: c, conversa } = await conversaFacebook(destinatario, conta);
    await enviarDirectFacebook({ data: { pageId: c.pageId, fbId: c.fbId, recipientId: conversa.clienteId, texto: mensagem } });
    return resposta({ enviado: true, canal, conta: c.username, para: conversa.nome, observacao: "A IA ficou pausada nesta conversa." });
  }),
});
