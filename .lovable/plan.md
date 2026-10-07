# Conversa do WhatsApp em tela cheia no celular

## Objetivo
Ao tocar em uma conversa no celular, abrir o atendimento como uma nova tela sobre a lista, ocupando toda a área disponível, no padrão do WhatsApp. A visualização em computador permanece como está, com lista e conversa lado a lado.

## Alterações
- Manter a tela inicial do WhatsApp no celular dedicada à lista de conversas, com números, busca, filtros e contadores.
- Ao selecionar uma conversa, ocultar a lista e abrir uma camada fixa em tela cheia, acima do menu e da barra superior do painel.
- Adicionar uma seta de voltar no cabeçalho da conversa para retornar à lista sem perder filtros, busca ou posição da rolagem.
- Organizar o cabeçalho móvel para o nome e telefone caberem corretamente; ações como encerrar atendimento e assumir/reativar IA continuarão acessíveis de forma compacta.
- Fazer mensagens e campo de resposta ocuparem a altura útil do celular, respeitando a área segura e o teclado, sem rolagem lateral ou cortes.
- Ao abrir a conversa, posicionar nas mensagens mais recentes; ao voltar, manter a lista no ponto anterior.

## Validação
- Conferir abertura, envio de texto e mídia, retorno à lista e troca entre conversas em largura de celular.
- Confirmar que o comportamento atual em tablet/computador não mudou.
- Verificar que não há sobreposição com a barra superior, menu lateral ou teclado do aparelho.

## Detalhes técnicos
A mudança ficará concentrada na página de conversas do WhatsApp, usando o limite móvel já adotado pelo projeto. A conversa será exibida como uma camada `fixed` em tela cheia somente no celular, reutilizando a conversa, mensagens e controles existentes.
