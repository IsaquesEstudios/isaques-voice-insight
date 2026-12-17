import { defineTool } from "@lovable.dev/mcp-js";
import { getMeuAcesso } from "@/lib/equipe.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";
import { statusConexaoInstagram } from "@/lib/instagram.functions";
import { statusConexaoFacebook } from "@/lib/facebook.functions";
import { getGeminiCredentialStatus } from "@/lib/whatsapp-ai.functions";
import { explicarErro, resposta, tentar } from "../apoio";

export default defineTool({
  name: "status_conta",
  title: "Situação da conta",
  description: "Mostra quem está conectado, se a assinatura libera o uso e quais contas de WhatsApp, Instagram e Facebook estão ligadas. Use primeiro quando algo falhar.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: () => tentar(async () => {
    const usuario = await getMeuAcesso();
    const parte = async <T>(acao: () => Promise<T>) => {
      try { return await acao(); } catch (e) { return { indisponivel: explicarErro(e) }; }
    };
    const [whatsapp, instagram, facebook, chaveIa] = await Promise.all([
      parte(async () => (await listarNumerosWhatsapp()).map((n) => ({ numero: n.display_phone_number, nome: n.nome ?? n.verified_name, situacao: n.status, temAssistente: Boolean(n.whatsapp_ai_agent_id) }))),
      parte(async () => { const s = await statusConexaoInstagram(); return { contas: s.contas.map((c) => `@${c.username}`), limiteDoPlano: s.limite, aviso: s.aviso }; }),
      parte(async () => { const s = await statusConexaoFacebook(); return { paginas: s.contas.map((c) => c.username), aviso: s.aviso }; }),
      parte(async () => getGeminiCredentialStatus()),
    ]);
    return resposta({
      usuario: { administrador: usuario.isOwner, nome: usuario.nome, funcao: usuario.funcao },
      whatsapp, instagram, facebook, chaveIa,
    });
  }),
});
