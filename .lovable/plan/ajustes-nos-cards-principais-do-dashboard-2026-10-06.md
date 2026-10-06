# Ajustes nos cards principais do dashboard

## Objetivo
Priorizar os indicadores operacionais mais importantes no topo do dashboard e redesenhar os cards para uma aparência mais limpa, moderna e fácil de comparar.

## Nova ordem da página
1. Cabeçalho e filtro de período.
2. **Canais da operação** no topo, antes dos indicadores gerais e gráficos.
3. Indicadores gerais.
4. Gráfico por canal e atividades recentes.

## Novo visual dos cards
- Substituir o visual atual por cards mais leves, com fundo limpo, borda discreta e menos efeitos.
- Criar cabeçalho compacto com ícone, nome do canal e acesso rápido à página correspondente.
- Organizar quatro indicadores em uma grade 2 × 2, com divisórias sutis e alinhamento consistente.
- Usar cor apenas para estados importantes: ativo, atenção e falha.
- Manter os tokens, temas claro/escuro e identidade visual atuais da Omniasyn.
- Preservar boa leitura em celular, tablet e desktop.

## Indicadores por canal

### Voz
- Números ativos.
- Campanhas ativas.
- Ligações realizadas no período selecionado.
- Transferências realizadas no período selecionado.

As linhas SIP e campanhas já possuem fontes confirmadas. Antes de exibir ligações e transferências, validar a resposta real do backend de voz; o painel atual não possui uma fonte confirmada para esses dois totais. Se o backend ainda não os fornecer, o card mostrará “Indisponível” com estado neutro, sem criar números estimados ou fictícios.

### WhatsApp
- Números ativos.
- Conversas ativas nas últimas 24 horas.
- Mensagens não lidas.
- Atendentes ativos, definidos como assistentes de IA vinculados aos números.

A janela de 24 horas será calculada a partir do horário atual e do fuso salvo no perfil do usuário, sem depender do filtro geral do dashboard.

### Reuniões
- Reuniões de hoje, respeitando o fuso do usuário.
- Reuniões agendadas.
- Reuniões realizadas.
- Reuniões acontecendo agora.

A contagem “acontecendo” usará o estado real das salas, seguindo a mesma verificação utilizada na página de reuniões, em vez de depender somente das datas salvas.

### Disparos
- Manter o card existente como quarto canal, no mesmo novo padrão visual, com campanhas ativas, agendadas, taxa de envio e falhas.

## Dados e precisão
- Atualizar a leitura consolidada do dashboard para trazer as novas contagens em paralelo.
- Substituir limites de listagem por contagens adequadas quando o total puder ultrapassar os limites atuais.
- Manter todos os dados restritos à conta principal, inclusive no acesso por colaborador.
- Manter o filtro de 7, 14, 30 e 90 dias para métricas históricas de Voz e Disparos.
- Isolar falhas por canal: se a integração de Voz estiver indisponível, WhatsApp, Disparos e Reuniões continuam carregando.

## Validação
- Conferir os totais contra as páginas de origem.
- Testar os períodos do filtro e o corte de 24 horas no fuso configurado.
- Validar carregamento, vazio, indisponibilidade e erro por card.
- Conferir visualmente o dashboard em desktop e celular.
- Executar checagem de tipos e confirmar a compilação da prévia.

## Limites
- Não alterar regras de campanhas, WhatsApp, reuniões, permissões ou assinatura.
- Não criar dados simulados para métricas que o backend de voz ainda não exponha.
