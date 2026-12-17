import { useState } from "react";
import { Alert, Button, Input, Textarea } from "@/design-system/the-cozy-codex-533835";
import "./mcp-section.css";

const ENDERECO = "https://app.omniasyn.com/mcp";
const CONFIG_CURSOR = JSON.stringify({ mcpServers: { Omniasyn: { url: ENDERECO } } }, null, 2);

const ferramentas = [
  ["status_conta", "Conferir assinatura e canais conectados."],
  ["listar_conversas", "Localizar contatos no WhatsApp, Instagram Direct e Facebook Messenger."],
  ["ler_conversa", "Consultar mensagens recentes e motivos de falha na entrega."],
  ["enviar_mensagem", "Enviar texto a contatos com conversa existente, dentro da janela de 24 horas. O envio pausa a IA na conversa."],
  ["pausar_ou_reativar_ia", "Assumir o atendimento ou devolver a conversa para a IA."],
  ["listar_leads", "Consultar leads captados pelos assistentes."],
  ["atualizar_lead", "Alterar a situação ou as anotações de um lead existente."],
  ["listar_reunioes", "Consultar a agenda, incluindo o Google Agenda quando conectado."],
  ["agendar_reuniao", "Criar um compromisso. Não envia convite nem mensagem ao cliente."],
  ["adicionar_membro_equipe", "Cadastrar um colaborador e enviar o convite por e-mail. Exige acesso de administrador."],
  ["listar_assistentes", "Consultar os assistentes e suas configurações."],
  ["configurar_assistente", "Editar instruções, temperatura e opções de um assistente existente."],
  ["consultar_publicacoes_instagram", "Consultar limite na Meta, publicações e erros."],
  ["agendar_publicacao_instagram", "Publicar agora ou agendar foto, carrossel, Reels ou Story a partir de links públicos de mídia."],
] as const;

export function McpSection() {
  const [aviso, setAviso] = useState("");
  const [copiando, setCopiando] = useState(false);
  async function copiar(texto: string, mensagem: string) {
    setCopiando(true);
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(mensagem);
    } catch {
      setAviso("Não foi possível copiar automaticamente. Selecione o texto no campo e copie manualmente.");
    } finally {
      setCopiando(false);
    }
  }

  return (
    <section className="mcp-settings" aria-labelledby="mcp-titulo">
      <header>
        <h2 id="mcp-titulo">Conexão MCP</h2>
        <p>Conecte o Claude ou o Cursor à sua conta Omniasyn para consultar informações e realizar ações por conversa.</p>
      </header>

      <Alert>Esta tela orienta a conexão; não indica que um assistente já está conectado. A conexão exige o serviço de autorização ativo e a versão publicada da Omniasyn.</Alert>

      <section aria-labelledby="mcp-endereco-titulo">
        <h3 id="mcp-endereco-titulo">Endereço de conexão</h3>
        <label htmlFor="mcp-endereco">Endereço do servidor MCP</label>
        <div className="mcp-settings-actions">
          <Input id="mcp-endereco" value={ENDERECO} readOnly />
          <Button variant="outline" disabled={copiando} onClick={() => copiar(ENDERECO, "Endereço copiado.")}>Copiar endereço</Button>
        </div>
        <p role="status" aria-live="polite">{aviso}</p>
        <p>A conexão usa seu login da Omniasyn e a tela de autorização. Não é necessário gerar uma chave de API nem colar sua senha no assistente.</p>
      </section>

      <section aria-labelledby="mcp-claude-titulo">
        <h3 id="mcp-claude-titulo">Como conectar no Claude</h3>
        <ol>
          <li>Abra Configurações → Conectores no Claude e escolha adicionar um conector personalizado.</li>
          <li>Informe o nome Omniasyn e cole o endereço de conexão acima.</li>
          <li>Se aparecer a escolha de autenticação, selecione OAuth e registro automático (DCR).</li>
          <li>Conecte, entre com sua conta Omniasyn e confira o pedido antes de clicar em Autorizar.</li>
          <li>Ative o conector na conversa e peça, por exemplo: “Liste minhas reuniões de hoje”.</li>
        </ol>
        <p>No Claude Desktop, use a área de conectores remotos; não é necessário editar um arquivo de configuração local.</p>
        <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp.md" target="_blank" rel="noreferrer">Guia oficial do Claude</a>
      </section>

      <section aria-labelledby="mcp-cursor-titulo">
        <h3 id="mcp-cursor-titulo">Como conectar no Cursor</h3>
        <ol>
          <li>Abra a área de configuração MCP do Cursor e adicione um servidor remoto no arquivo mcp.json.</li>
          <li>Use a configuração abaixo. Se já houver outros servidores, acrescente apenas Omniasyn dentro de mcpServers, sem apagar os demais.</li>
          <li>Conclua o login da Omniasyn pelo navegador, confira o pedido e autorize a conexão.</li>
        </ol>
        <label htmlFor="mcp-cursor-config">Configuração JSON para o Cursor</label>
        <Textarea id="mcp-cursor-config" rows={7} readOnly value={CONFIG_CURSOR} />
        <Button variant="outline" disabled={copiando} onClick={() => copiar(CONFIG_CURSOR, "Configuração do Cursor copiada.")}>Copiar configuração</Button>
        <a href="https://cursor.com/docs/mcp" target="_blank" rel="noreferrer">Guia oficial do Cursor</a>
      </section>

      <section aria-labelledby="mcp-ferramentas-titulo">
        <h3 id="mcp-ferramentas-titulo">Ferramentas disponíveis (14)</h3>
        <p>A conexão respeita a conta, a assinatura e as permissões de quem autoriza. Conectar não libera funções bloqueadas no painel.</p>
        <dl>
          {ferramentas.map(([nome, descricao]) => (
            <div className="mcp-settings-tool" key={nome}>
              <dt>{nome}</dt>
              <dd>{descricao}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="mcp-limites-titulo">
        <h3 id="mcp-limites-titulo">Limites e cuidados</h3>
        <p>O assistente pode enviar mensagens, convidar membros e publicar conteúdo quando você solicitar. Confira destinatários, conteúdo e horários antes de autorizar essas ações no aplicativo conectado.</p>
        <ul>
          <li>Fora da janela de 24 horas, o envio de texto é recusado com o motivo. O envio de templates do WhatsApp continua em Disparos.</li>
          <li>Esta versão edita assistentes existentes; não cria novos assistentes.</li>
          <li>Fotos e vídeos de publicações precisam de links públicos que continuem disponíveis até a publicação e devem respeitar as regras da Meta.</li>
          <li>Esta conexão permite que seu assistente externo use a Omniasyn. Não configura o assistente da Omniasyn para consultar outros servidores MCP.</li>
        </ul>
        <p>Se a conexão falhar, confira se a versão está publicada e se a autorização está ativa. Depois de conectar, peça ao assistente para consultar status_conta quando houver um bloqueio.</p>
      </section>
    </section>
  );
}