# Direct do Instagram

## Ativação

1. No banco externo já utilizado pelo aplicativo, execute `docs/migrations/20261129_instagram_direct.sql`. Não execute este arquivo no banco interno da Lovable.
2. Publique a aplicação. No produto Instagram do aplicativo Meta, configure o callback de mensagens `https://app.omniasyn.com/api/public/webhooks/instagram` e assine `messages`. A verificação utiliza o mesmo token compartilhado `META_WHATSAPP_VERIFY_TOKEN` já configurado; reentre-o de modo seguro se precisar alterá-lo. Não altera o webhook de WhatsApp.
3. A conta profissional precisa estar inscrita nos eventos do aplicativo e autorizar `instagram_manage_messages`, `pages_manage_metadata` e as permissões já solicitadas pelo login. A Meta limita esses eventos às contas/testadores autorizados enquanto o aplicativo não está aprovado.
4. No Direct, abra Configurar IA, escolha um assistente existente, habilite Responder automaticamente e salve. A chave Gemini do proprietário deve estar configurada em Chaves de API.

## Comportamento

- A IA responde a novas mensagens de texto recebidas por webhook, mesmo com a página fechada. Não responde ao histórico ao ligar, nem a mensagens com mais de 24h, ecos ou mensagens apagadas. Anexos não são interpretados nesta versão.
- O switch da conversa permite assumir o atendimento ou devolver à IA. Uma resposta manual enviada pelo painel pausa a IA primeiro. Mensagens humanas enviadas pelo aplicativo Instagram também pausam, quando a Meta entrega os ecos.
- A conexão e o assistente são revalidados antes de enviar. Reentregas do mesmo evento não geram resposta duplicada; as falhas ficam registradas, sem repetição automática para evitar envios duplicados.
- O filtro IA contém conversas automáticas não assumidas; Pendente contém as demais. Busca por nome/@ é aplicada dentro do filtro no servidor. A API retorna até 100 conversas por consulta.
- Fixações são locais, separadas por usuário autenticado e conta Instagram; o comando aparece apenas no menu de botão direito.

## Perfil do contato

- O painel usa o IGSID de uma conversa verificada na conta vinculada, nunca token enviado pelo navegador. Usa Graph API v26, já utilizada na integração, sem nova Edge Function.
- Os perfis são guardados por proprietário + conta Instagram + IGSID por 24h no banco externo. Atualizar força uma nova consulta.
- Fotos são copiadas para o bucket privado `instagram-avatars` da Lovable Cloud em caminhos isolados por proprietário/conta/IGSID. Apenas o servidor pode ler/escrever; a tela recebe URL assinada por uma hora. Não há acesso anônimo nem por usuários diretamente ao bucket.
- Business Discovery depende das permissões/requisitos da Meta. Sem dados profissionais, mostra somente o básico. Ausência de curtidas não é zero e a taxa usa somente comentários nesses casos. Uma única publicação não fornece intervalo suficiente para estimar posts por semana.
- Sem autorização ou com perfil bloqueado, mostra Perfil indisponível; falhas temporárias permitem tentar novamente.

## Portabilidade

Código, cache, controles e conexão usam o banco externo e as credenciais atuais. Em outra hospedagem, migre também as fotos do bucket privado e adapte a assinatura de URLs; nenhum fluxo de atendimento Lovable é necessário.