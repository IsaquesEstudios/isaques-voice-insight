# YouTube e Google Meu Negócio no painel — desenho

Situação: aprovado em 01/01/2027. Decisão posterior da pessoa: telas em Em breve, sem lista de contas liberadas.

## Para que serve
Deixar as funções do YouTube e do Google Meu Negócio prontas e funcionando para gravar o vídeo que o Google exige na aprovação do aplicativo. Depois de aprovadas, liberar aos clientes.

## Metas
- YouTube: conectar canal, métricas, comentários, publicar e agendar.
- Google Meu Negócio: conectar empresa, métricas, avaliações, publicar e link de avaliação.
- Cada permissão pedida ao Google aparece em uso real no vídeo.
- As telas ficam na seção Em breve do menu, para o Google conseguir acessá-las na análise.

## Fora desta etapa
- IA respondendo sozinha: ela sugere, a pessoa confere e envia.
- Vídeos acima de 100 MB, limite atual do painel.
- Cobrança por canal ou empresa extra.
- Envio automático do link de avaliação.
- Perguntas e respostas do Google Meu Negócio.

## O que não pode acontecer
- Afetar a conexão da Agenda ou as postagens do Instagram.
- Publicar o mesmo vídeo duas vezes.
- Mostrar dados de exemplo no vídeo enviado ao Google.
- Pedir avaliação só a clientes satisfeitos; o texto do link é igual para todos.

## Caminhos considerados
1. **Direto com o Google (escolhido).** Sem mensalidade de terceiros e com a marca Omniasyn. Exige as aprovações. O vídeo pedido só faz sentido neste caminho.
2. **Serviço intermediário.** Pode adiantar aprovações, mas cria custo e dependência.

## Telas
A seção Em breve ganha dois itens, com os mesmos atalhos no topo usados pelo Instagram.

**YouTube**
- Métricas: visualizações, tempo assistido, inscritos ganhos e perdidos, vídeos mais vistos; 7, 28 e 90 dias.
- Comentários: lista por vídeo, "Sugerir resposta", edição e "Responder".
- Publicar: vídeo, título, descrição, visibilidade (público, não listado, privado), indicação de conteúdo infantil, agora ou agendado.
- Configurações: conectar e desconectar.

**Google Meu Negócio**
- Métricas: aparições na busca e no Maps, ligações, rotas e cliques no site.
- Avaliações: nota, texto, resposta atual, "Sugerir resposta", edição e envio.
- Publicar: novidade, oferta ou evento, com foto e botão.
- Configurações: conectar, escolher a empresa, copiar o link de avaliação ou abrir uma conversa do WhatsApp com ele escrito.

## Regras
- Um canal e uma empresa por cliente no início.
- Telas em Em breve, com acesso conforme a permissão do colaborador.
- Conexão separada da Agenda, com tabela e endereço de retorno próprios e sem `include_granted_scopes`.
- Códigos de acesso criptografados como os do Instagram, nunca enviados ao navegador.
- Desconectar apaga os códigos e os dados guardados do cliente naquela rede. Retirar a permissão no Google vale para o aplicativo inteiro; por isso isso só é feito quando a mesma conta Google não está em uso na Agenda ou na outra rede.
- Métricas consultadas na hora, com memória curta. Nada de histórico próprio nesta etapa: o YouTube exige reconferir a autorização a cada 30 dias.
- Limites somados de todos os clientes no YouTube: 100 envios por dia e 10.000 unidades; cada resposta a comentário custa 50. Ao acabar, avisar que volta no dia seguinte, sem repetir tentativas.
- Conexão vencida ou retirada: mostrar "Conecte novamente".

## Permissões pedidas
| Permissão | Uso |
|---|---|
| `youtube.force-ssl` | canal, vídeos, comentários, respostas e envio |
| `youtube.readonly` | exigida pela consulta de métricas |
| `yt-analytics.readonly` | tempo assistido e evolução |
| `business.manage` | todas as funções do Google Meu Negócio |

Conferir no início do plano se `youtube.force-ssl` cobre tudo; só acrescentar outra se faltar.

## Construção
- Partir da `main`, em versão própria.
- Reaproveitar a fila de publicações. `redes_contas` e `publicacao_destinos` passam a aceitar as duas redes e seus tipos; `passo()` da fila, hoje só do Instagram, chama o envio de cada rede.
- YouTube: envio retomável, guardando o endereço da sessão. Depois de uma falha, consultar a sessão antes de reenviar.
- Google Meu Negócio: postagens pela API v4.9. Avaliações também pela v4.9: o Google não anunciou a retirada dela, e a nova ainda está em fase alfa.
- Mudança de banco em arquivo de migração, aplicada só com OK.
- Testes automáticos: permissões, fila, falha no meio do envio, limites e conta não liberada. Repetir os testes do Instagram e da Agenda.

## Antes da gravação
1. Pedir acesso às APIs do Google Meu Negócio no mesmo projeto do Google usado pelo painel. Exige perfil verificado e ativo há mais de 60 dias, site e e-mail que seja dono ou administrador do perfil. Cota 0 = não aprovado; 300 = aprovado.
2. Ativar as APIs e declarar as permissões no projeto.
3. Atualizar Política de Privacidade e Termos, que hoje só citam o Google Agenda: YouTube, Google Meu Negócio, uso de IA nas sugestões, como retirar o acesso e links dos termos do YouTube e da privacidade do Google.
4. Aplicar o banco e publicar.
5. Testar tudo com canal e empresa reais.

## Roteiro do vídeo (um só, para as duas redes)
Tela de permissão em inglês, navegador com o endereço visível, narração ou legenda explicando cada passo.
1. Abrir o Omniasyn e dizer o que ele faz.
2. YouTube > Configurações > Conectar. Mostrar a tela de permissão inteira e aceitar.
3. Métricas, mostrando o tempo assistido.
4. Comentários: sugerir, editar, responder e abrir o YouTube para mostrar a resposta.
5. Publicar um vídeo curto e abrir no YouTube.
6. Google Meu Negócio > Conectar. Mostrar a tela de permissão inteira e aceitar.
7. Métricas, resposta a uma avaliação e publicação de novidade, mostrando o resultado no Google.
8. Copiar o link de avaliação.
9. Desconectar as duas contas.

Se o acesso ao Google Meu Negócio demorar ou for recusado, gravar primeiro só os passos do YouTube e pedir apenas as permissões dele.

## Pronto quando
Todos os passos do roteiro funcionam com contas reais.

## Fontes
- https://support.google.com/cloud/answer/13804565
- https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
- https://developers.google.com/my-business/content/prereqs
- https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
- https://developers.google.com/youtube/terms/developer-policies
