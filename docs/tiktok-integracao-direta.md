# TikTok: integração direta e transferível

O login usa o aplicativo próprio do TikTok, a API oficial e o banco externo da aplicação. Não usa conectores, workflows ou gateway Lovable.

## Configuração

1. Execute `docs/migrations/20261125_tiktok_oauth.sql` no banco externo.
2. Configure no servidor `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` e `TIKTOK_ENCRYPTION_KEY`. A chave de criptografia deve ser forte e ficar guardada com segurança para a migração de hospedagem; não troque sem migrar os tokens cifrados ou reconectar as contas.
3. Configure `TIKTOK_REDIRECT_URI` se o domínio mudar. Padrão: `https://app.omniasyn.com/api/public/tiktok/callback`.
4. Cadastre exatamente esse endereço no Login Kit do aplicativo TikTok. Não use callback de conectores Lovable.
5. Publique o aplicativo para disponibilizar o retorno no domínio oficial.

## Gravação e limites

- As três telas abrem o consentimento **oficial** do TikTok, pedindo as permissões da respectiva página e mantendo as já autorizadas.
- O retorno confirma o perfil real e salva os tokens cifrados na conta proprietária. O estado de autorização só pode ser consumido uma vez, pela conta autenticada que iniciou a solicitação.
- Cancelar, fechar a janela ou receber uma recusa não cria uma conexão fictícia.
- Os dados e ações de vídeos/parceiros continuam sendo demonstrativos; este trabalho implementa o login, não essas operações. Não apresente essas ações como chamadas reais no vídeo de revisão.
- Permissões restritas dependem da aprovação e dos produtos habilitados pelo TikTok; um consentimento bem-sucedido pode conceder só parte das permissões pedidas.
- A conexão salva reaparece nas três telas. Ao expirar o acesso, o controle solicita nova autorização; renovação automática e chamadas operacionais dos demais produtos não fazem parte desta etapa.

## Transferência

Leve o código, o banco externo e as mesmas variáveis de ambiente para a nova hospedagem. Preserve especialmente `TIKTOK_ENCRYPTION_KEY` para conseguir decifrar as conexões existentes. Se o domínio mudar, atualize o retorno no servidor e no TikTok. Nenhuma credencial depende de `LOVABLE_API_KEY`.