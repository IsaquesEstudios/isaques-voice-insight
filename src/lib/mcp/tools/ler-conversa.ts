import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listarMensagensWhatsapp } from "@/lib/whatsapp.functions";
import { motivoFalhaWhatsapp } from "@/lib/whatsapp-erros";
import { conversaFacebook, conversaInstagram, conversaWhatsapp } from "../conversas";
import { resposta, tentar } from "../apoio";

export default defineTool({
  name: "ler_conversa",
  title: "Ler conversa",
  description: "Lê as mensagens mais recentes de uma conversa, incluindo o motivo quando uma mensagem não foi entregue. Não marca a conversa como lida.",
  inputSchema: {
    canal: z.enum(["whatsapp", "instagram", "facebook"]).describe("Canal da conversa."),
    contato: z.string().min(1).max(120).describe("Nome, usuário, telefone ou identificador do contato."),
    conta: z.string().max(100).optional().describe("Conta do Instagram ou Página, quando houver mais de uma."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  handler: ({ canal, contato, conta }) => tentar(async () => {
    if (canal === "whatsapp") {
      const c = await conversaWhatsapp(contato);
      const { itens } = await listarMensagensWhatsapp({ data: { conversaId: c.id, marcarLida: false } });
      return resposta({ contato: { id: c.id, nome: c.nome, telefone: c.telefone }, mensagens: itens.map((m) => ({
        de: m.direcao === "entrada" ? "cliente" : "empresa", texto: m.texto ?? `(${m.tipo})`, em: m.criado_em,
        ...(m.status?.startsWith("failed") || m.status === "falhou" ? { falha: motivoFalhaWhatsapp(m.status) } : {}),
      })) });
    }
    const { conversa } = canal === "instagram" ? await conversaInstagram(contato, conta) : await conversaFacebook(contato, conta);
    return resposta({ contato: { id: conversa.clienteId, nome: conversa.nome }, iaAtiva: conversa.iaAtiva, ultimaMensagemDoContatoEm: conversa.ultimaClienteEm,
      mensagens: conversa.msgs.map((m) => ({ de: m.de, texto: m.texto, hora: m.hora })) });
  }),
});
