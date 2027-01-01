# Aprovação do YouTube e do Google Meu Negócio

## 1. Projeto no Google Cloud
Usar o mesmo projeto do Google Agenda do painel.
- Ativar: YouTube Data API v3, YouTube Analytics API, My Business Account Management API, My Business Business Information API, Business Profile Performance API e Google My Business API. As do Google Meu Negócio só aparecem depois do acesso liberado.
- Endereço de retorno do cliente OAuth: `https://app.omniasyn.com/api/public/google-redes/callback`
- Permissões a declarar: `youtube.force-ssl`, `youtube.readonly`, `yt-analytics.readonly`, `business.manage`.

## 2. Pedido de acesso ao Google Meu Negócio
Formulário: https://support.google.com/business/contact/api_default, opção "Application for Basic API Access".
Precisa do número do projeto e de um e-mail dono ou administrador de um perfil verificado e ativo há mais de 60 dias.

Texto sugerido:
> Omniasyn (https://app.omniasyn.com) is a customer service platform for small businesses. Business owners connect their own Business Profile to see performance metrics, read and reply to reviews, and create posts. Every reply and post is written or approved by the business owner. We never act on a profile without the owner's authorization.

## 3. Justificativa das permissões
- `youtube.force-ssl`: Omniasyn lists the comments on the user's own channel, publishes the replies the user submits, and uploads the videos the user creates in the app. Posting comment replies requires this scope, and it also covers uploading.
- `youtube.readonly`: required by the YouTube Analytics API `reports.query` method, used to show the metrics of the user's own channel.
- `yt-analytics.readonly`: Omniasyn shows the user views, watch time and subscriber changes for their own channel. This data is not available in the YouTube Data API.
- `business.manage`: Omniasyn shows performance metrics and reviews of the user's own business, publishes the review replies and posts the user submits, and provides the review link. This is the only scope available for these APIs.

## 4. Gravação
Um vídeo para as duas redes, com a tela de permissão em inglês, o endereço do navegador visível e narração ou legenda.
1. Abrir o Omniasyn e dizer o que ele faz.
2. Em breve > YouTube > Configurações > Conectar com o Google. Mostrar a tela de permissão inteira e aceitar.
3. Métricas: visualizações e tempo assistido.
4. Comentários: sugerir, editar, responder e mostrar a resposta no YouTube.
5. Publicações: publicar um vídeo curto e abrir no YouTube.
6. Em breve > Google Meu Negócio > Configurações > Conectar com o Google. Mostrar a tela de permissão inteira, aceitar e escolher a empresa.
7. Métricas, resposta a uma avaliação e publicação de uma novidade, mostrando o resultado no Google.
8. Copiar o link de avaliação.
9. Desconectar as duas contas.

Sem dados de exemplo. Se o acesso ao Google Meu Negócio demorar, gravar só os passos do YouTube e declarar só as permissões dele.
Para a análise, criar uma conta de teste no Omniasyn com acesso liberado e informar ao Google como entrar.
