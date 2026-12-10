# Facebook Messenger

1. Aplicar `docs/migrations/20261210_facebook_messenger.sql` no banco externo da aplicação (não no banco gerenciado da prévia).
2. No aplicativo Meta usado pelo Instagram, configurar o objeto de webhook **Page**, com callback `https://app.omniasyn.com/api/public/webhooks/facebook` e o mesmo token de verificação já usado no WhatsApp. Inscrever `messages` e `messaging_postbacks`.
3. Autorizar `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata` e `pages_messaging`; publicar o app e obter acesso avançado/revisão da Meta para Páginas de clientes fora dos usuários de teste.
4. Publicar a Omniasyn, abrir Facebook → Configurações, conectar as Páginas e selecionar o assistente. O token da Página fica cifrado no servidor.
5. Enviar uma mensagem real à Página e conferir resposta, atendimento humano e Finalizar. A janela padrão do Messenger é de 24 horas; não se usa tag para contorná-la.

Facebook possui tabelas, chaves de cache e controles próprios. Os prompts, marcadores de transferência/conclusão, agendamento e reserva ChatGPT usam os mesmos módulos dos outros canais. Nenhum preço ou assinatura Stripe é alterado pela conexão do Facebook.
