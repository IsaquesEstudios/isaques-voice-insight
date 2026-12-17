import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listarConversasWhatsapp } from "@/lib/whatsapp.functions";
import { listarDirectInstagram } from "@/lib/instagram.functions";
import { listarDirectFacebook } from "@/lib/facebook.functions";
import { contaFacebook, contaInstagram } from "../contas";
import { dentroDaJanela, resposta, tentar } from "../apoio";

export default defineTool({
  name: "listar_conversas",
  title: "Listar conversas",
  description: "Lista as conversas recentes de um canal (WhatsApp, Direct do Instagram ou Messenger do Facebook), com o identificador de cada contato e se ainda é possível responder.",
  inputSchema: {
    canal: z.enum(["whatsapp", "instagram", "facebook"]).describe("Canal das conversas."),
    busca: z.string().max(60).optional().describe("Nome, usuário ou telefone para filtrar."),
    filtro: z.enum(["todos", "ia", "pendente"]).optional().describe("ia: atendidas pela IA; pendente: aguardando resposta humana."),
    conta: z.string().max(100).optional().describe("Usuário da conta do Instagram ou nome da Página, quando houver mais de uma."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  handler: ({ canal, busca, filtro, conta }) => tentar(async () => {
    if (canal === "whatsapp") {
      const { itens, proximo } = await listarConversasWhatsapp({ data: { busca: busca ?? null, filtro: filtro ?? "todos" } });
      return resposta({
        conversas: itens.map((c) => ({ id: c.id, nome: c.contato_nome, telefone: c.contato_wa_id, ultimaMensagem: c.ultima_mensagem, ultimaEm: c.ultima_em, naoLidas: c.nao_lidas, iaPausada: c.manual_takeover, atendente: c.atendente_nome })),
        haMais: Boolean(proximo),
      });
    }
    const mapear = (lista: { clienteId: string; nome: string; usuario: string; ultimaClienteEm: string | null; iaAtiva: boolean; finalizada: boolean; msgs: { de: string; texto: string }[] }[]) =>
      lista.slice(0, 40).map((c) => ({ id: c.clienteId, nome: c.nome, usuario: c.usuario || null, ultimaMensagemDoContatoEm: c.ultimaClienteEm,
        podeResponderAgora: dentroDaJanela(c.ultimaClienteEm), iaAtiva: c.iaAtiva, finalizada: c.finalizada, ultimaMensagem: c.msgs[c.msgs.length - 1] ?? null }));
    if (canal === "instagram") {
      const c = await contaInstagram(conta);
      return resposta({ conta: `@${c.username}`, conversas: mapear(await listarDirectInstagram({ data: { pageId: c.pageId, igId: c.igId, busca: busca ?? "", filtro: filtro ?? "todos" } })) });
    }
    const c = await contaFacebook(conta);
    return resposta({ conta: c.username, conversas: mapear(await listarDirectFacebook({ data: { pageId: c.pageId, fbId: c.fbId, busca: busca ?? "", filtro: filtro ?? "todos" } })) });
  }),
});
