import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { EMISSOR_LOGIN } from "./emissor";
import statusConta from "./tools/status-conta";
import listarConversas from "./tools/listar-conversas";
import lerConversa from "./tools/ler-conversa";
import enviarMensagem from "./tools/enviar-mensagem";
import controlarIa from "./tools/controlar-ia";
import { atualizarLeadTool, listarLeadsTool } from "./tools/leads";
import { agendarReuniaoTool, listarReunioesTool } from "./tools/agenda";
import adicionarMembro from "./tools/equipe";
import { configurarAssistenteTool, listarAssistentesTool } from "./tools/assistentes";
import { agendarPublicacaoTool, consultarPublicacoesTool } from "./tools/publicacoes";

export default defineMcp({
  name: "isaques-voice-hub",
  title: "Isaques Voice Hub",
  version: "0.1.0",
  instructions:
    "Ferramentas do painel Omniasyn: conversas e envio de mensagens no WhatsApp, Direct do Instagram e Messenger, leads, agenda, equipe, assistentes virtuais e publicações do Instagram. Responda em português. Quando uma ferramenta devolver um erro, repasse o motivo ao usuário exatamente como veio e sugira o próximo passo indicado. Para falar com um contato pelo nome, a ferramenta localiza a conversa; se houver mais de um contato parecido, pergunte ao usuário qual é. Use status_conta para conferir conexões e assinatura.",
  auth: auth.oauth.issuer({
    issuer: EMISSOR_LOGIN,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    statusConta, listarConversas, lerConversa, enviarMensagem, controlarIa,
    listarLeadsTool, atualizarLeadTool, listarReunioesTool, agendarReuniaoTool,
    adicionarMembro, listarAssistentesTool, configurarAssistenteTool,
    consultarPublicacoesTool, agendarPublicacaoTool,
  ],
});
