# Dashboard geral da Omniasyn

## Objetivo
Transformar a página inicial em uma visão consolidada de toda a operação, usando a imagem enviada apenas como referência de variedade e hierarquia das informações. O painel manterá as cores, tipografia, tema claro/escuro, menu e barra superior atuais da Omniasyn.

## Estrutura da nova página
- Manter o filtro de período: 7, 14, 30 e 90 dias.
- Criar uma grade modular adaptável com o mesmo peso para:
  - **Voz:** linhas configuradas, campanhas em andamento, contatos processados e andamento.
  - **WhatsApp:** conversas recentes, mensagens não lidas e números conectados.
  - **Disparos:** campanhas ativas/agendadas, enviados, falhas e taxa de entrega.
  - **Reuniões:** reuniões de hoje, ao vivo, próximas e atas disponíveis.
- Adicionar um resumo superior com os principais números reais do período.
- Adicionar uma visualização de atividade por canal, sem misturar métricas incompatíveis.
- Adicionar uma área de atenção com falhas de disparo, mensagens não lidas e eventos próximos.
- Adicionar uma linha do tempo recente reunindo conversas, campanhas e reuniões, com acesso direto à área correspondente.
- Em telas menores, reorganizar os blocos em uma coluna sem perder informações essenciais.

## Dados e comportamento
- Criar uma leitura consolidada e autenticada para WhatsApp, disparos e reuniões, sempre limitada à conta principal — inclusive quando o acesso for de um colaborador.
- Reaproveitar as consultas já existentes de campanhas de voz e reuniões, carregando os módulos em paralelo e mantendo cache independente para evitar travamentos.
- Aplicar o período escolhido às métricas históricas e mostrar claramente quando uma informação representa estado atual.
- Usar somente dados existentes. Métricas sem fonte confiável hoje, como custo por lead e um funil unificado de qualificação entre canais, não serão inventadas.
- Cada bloco terá estado de carregamento, vazio e erro isolado; uma integração indisponível não bloqueará o restante do painel.

## Direção visual
- Usar o padrão visual atual da Omniasyn e seus tokens sem introduzir nova paleta ou tipografia.
- Composição em blocos modulares de tamanhos diferentes, inspirada na referência, mas integrada ao produto atual.
- Cartões compactos, bordas discretas, ícones dos módulos e destaques semânticos para sucesso, atenção e falha.
- Movimentos sutis apenas em estados e interações, respeitando a preferência de redução de movimento.

## Detalhes técnicos
- Concentrar as agregações novas em uma função própria do dashboard, sem expor credenciais ou dados de outras contas.
- Separar os componentes visuais do resumo, módulos, alertas e atividade recente para manter a página leve e legível.
- Preservar a proteção atual por assinatura e permissões; links só aparecem quando o colaborador pode acessar a página de destino.
- Validar o resultado com checagem de tipos, estado da prévia e inspeção visual em desktop e celular.

## Limites desta entrega
- Não alterar regras das campanhas, conversas, reuniões, assinatura ou permissões.
- Não criar métricas comerciais artificiais nem modificar o banco apenas para preencher o painel.
