# Ajustes WhatsApp e atendimento

## Grupos na lista de conversas e filtros
- [x] Menu de três pontinhos antes de Todos, com Criar grupo e seleção por nome/número; conferido com dados temporários.
- [x] Envio de convites oficiais e resultado individual, sem adicionar pessoas sem aceite; janela de 24h testada.
- [x] Filtros independentes da conversa aberta e nova consulta a cada clique; 17 testes passaram e controles conferidos com dados temporários.
- [ ] Conferir filtros, criação e envio na conta real — sessão externa indisponível neste ambiente; nenhuma mensagem nem grupo real criado nos testes.

## Configurações, voz, vídeo e grupos
- [x] Remover Perfil, Empresa e Webhooks de Configurações; adicionar Voz (números) e Vídeo.
- [x] Ligação pelo computador: teclado, número de origem, falar pelo microfone ou assistente virtual com prompt de funcionamento.
- [x] Campanhas: campos descobertos pelo CSV, coloridos como [campo] no prompt, e prompt de funcionamento; 5 testes das regras passam.
- [x] Grupos do WhatsApp: criar, listar e copiar convite pelo número oficial, com o motivo da recusa da Meta; 3 testes passam.
- [ ] Servidor de ligações (externo) ler `assistente`, `campos`, `prompt_ligacao` e `prompt_funcionamento`, e o agente de voz não entrar em salas com `sem_agente` — depende do servidor de ligações do dono.
- [ ] Testar ligação real pelo computador e criação real de grupo — exigem número com tronco ativo e conta oficial verificada; a sessão externa não abre no ambiente de teste.

## Acesso por assinatura e cortesia
- [x] Verificação no servidor em todas as funções do painel, respostas automáticas da IA, campanhas e publicações agendadas.
- [x] Cortesia automática e registrada no banco para contas criadas até 16/12/2026; regra testada com as contas reais.
- [x] Cortesia só para quem nunca assinou: quem cancela ou deixa vencer não volta ao gratuito; cortesia da conta com assinatura vencida revogada.
- [ ] Rodar no banco externo o arquivo único de pendências (etiquetas de leads, contas extras do Instagram, temperatura da IA e publicações do Instagram) — execução externa indisponível daqui.
- [ ] Conferir a tela de bloqueio e a Cobrança com uma conta nova e uma de cortesia — a sessão externa não abre no ambiente de teste.
- [ ] Publicar para a trava valer no endereço oficial.

## Assistentes — prompt único e temperatura
- [x] Reunir assuntos e condições de transferência no prompt, preservando o conteúdo antigo e salvando a unificação junto com a limpeza dos campos separados.
- [x] Adicionar temperatura com explicação correta e enviar aos modelos compatíveis nos três canais.
- [x] Preparar docs/migrations/20261212_assistente_temperatura.sql; testes de prompt, geração e salvamento aprovados; compilação sem erros.
- [ ] Ativar temperatura personalizada — aplicar a migração no banco externo; execução externa indisponível daqui, padrão 0,7 mantém o atendimento funcionando.
- [ ] Conferir salvar/reabrir pela interface real — a sessão de teste do Lovable Cloud é redirecionada para a entrada pela autenticação externa.

## Contas extras — assinatura flexível
- [x] Preços mensais de R$ 50 por canal criados na Stripe real, sem cobrar clientes.
- [x] Confirmação com valor atual, adicional, novo total mensal e proporcional; cotação assinada, expiração e proteção contra duplicidade/pagamento pendente.
- [x] Limites contratados aplicados às conexões dos dois canais; cobrança detalha adicionais e preço do Direct Instagram.
- [x] 25 testes passaram; confirmação e cancelamento conferidos no computador e celular com dados temporários, sem cobrança real.
- [ ] Ativar várias contas de Instagram — executar docs/migrations/20261210_contas_extras.sql no banco externo; execução SQL externa indisponível. Compra bloqueada até a preparação.
- [ ] Conferir contratação em assinatura real pela interface — sessão externa do titular indisponível; nenhuma assinatura real foi alterada neste teste.

## Menu — controle de expansão e espaço do conteúdo
- [x] Restaurar o botão para expandir e recolher o menu compacto.
- [x] Confirmar que o menu fixado aberto reajusta a página, sem cobrir o conteúdo; teste isolado mediu a largura antes, depois e ao recolher, sem erros. A conta externa real não foi acessada.

## Menu compacto e ajuda do atendimento
- [x] Remover a seta de expansão do menu compacto, mantendo a abertura ao passar o mouse.
- [x] Adicionar ajuda “?” ao lado do título da fila de atendimento, com explicação ao clicar.
- [x] Ajuda abre e fecha ao clicar; seta ausente; expansão, clique fora e celular conferidos com dados temporários, sem erros; 7 testes do menu passaram. Conta externa real não utilizada nesta conferência visual.

## Menu — balões, busca e recolhimento
- [x] Remover balões dos itens do menu e manter a barra de pesquisa atrás da expansão lateral.
- [x] Recolher o menu ao clicar fora ou no botão, sem reabrir imediatamente pelo foco.
- [x] Conferir os três comportamentos com apresentação isolada e dados temporários; 7 testes passaram e build OK. A conta externa real não foi acessível nesta conferência.

## Reuniões — link padrão e sino superior
- [x] Link padrão por assistente para reuniões locais sem Google, na confirmação e nos lembretes.
- [x] Aviso de reuniões sem Google no sino superior, sem ícone inferior novo.
- [ ] Conferir salvamento, agendamento e aviso com sessão externa real — acesso autenticado externo necessário.

## Infraestrutura de e-mail
- [x] Preparar envio gerenciado para mail.omniasyn.com, registro de modelos e prévia protegida.
- [x] Domínio verificado; convite da equipe e lembrete de reunião enviados por e-mail, com envio real de teste aceito.

## Armazenamento, TikTok e atividade recente
- [x] Atividade recente mais compacta, com mais itens.
- [x] Remover páginas, menu e integração do TikTok.
- [x] Armazenamento de 250 MB em Configurações, aviso aos 80% e três formas de limpeza após 120 dias.
- [ ] Ativar medição e limpeza — aplicar docs/migrations/20261208_armazenamento.sql no banco externo; não há acesso SQL externo disponível.

## Assistentes — captura em Opções
- [x] Unificar o cadastro em Identidade, Opções e Inteligência, com captura opcional e pop-up para adicionar/editar campos.
- [x] Três testes de ativação, desativação e preservação do rascunho aprovados; build OK.
- [ ] Conferir salvamento e reabertura pela interface autenticada — a sessão de teste do Lovable Cloud não acessa a autenticação externa; abertura redirecionou para a entrada.

## Responder e controle de IA no Direct
- [x] Responder inclui apenas conversas não finalizadas e sem IA atendendo, nas duas redes.
- [x] Manter o controle de IA visível no Direct, com a configuração global respeitada.
- [x] 27 testes aprovados e build OK; abertura sem sessão redireciona à entrada sem erros.
- [ ] Validar filtro e botão em conversas reais — sessão da conta externa indisponível; estado de encerramento do WhatsApp depende da coluna status_atendimento já prevista na migração de recuperação.

## Redes sociais — menu e faixa superior
- [x] Reunir WhatsApp e Instagram em Redes sociais, com um item por rede e atalhos internos do Instagram.
- [x] Colocar os atalhos ao lado da seleção de números ou título, dividindo a faixa igualmente no computador e empilhando no celular.
- [x] Conferir faixa compartilhada e atalhos em computador/celular com apresentação isolada; 11 testes existentes passaram e build OK.
- [ ] Conferir as seis páginas com conta real — sessão externa do proprietário indisponível.

## Direct — resumo do perfil
- [x] Mostrar identidade, relacionamento e seguidores disponíveis; complementar com seguindo, publicações, bio e site quando a Meta retornar.
- [x] Remover engajamento e grade de posts; preservar dados básicos quando campos opcionais ou cache falharem.
- [x] 15 testes aprovados; resumo, atualizar e fechar conferidos em computador e celular com dados temporários, sem erros.
- [ ] Validar leitura de perfil real — sessão externa do proprietário indisponível nesta conferência.

## Padronização Direct e WhatsApp
- [x] Ampliar filtros para toda a largura e renomear Pendente para Responder nas duas telas.
- [x] Igualar largura, alinhamento e espaçamento dos contatos do Direct ao WhatsApp e reservar o campo de mensagem.
- [x] Conferir apresentação em computador e celular com dados temporários; 13 testes passaram e build OK. Conta externa real não disponível para esta conferência.

## Direct — alinhamento e atendimento
- [x] Alinhar contatos sem ícone, reduzir a coluna lateral e adicionar busca e filtros Todos / IA / Pendente.
- [x] Exibir fixação somente no menu de botão direito, no Direct e nas conversas do WhatsApp.
- [x] Preparar configuração persistente e respostas automáticas via webhook assinado, sem misturar atendimento humano.
- [x] Preparar painel de perfil do contato com métricas reais, cache de 24h e fotos privadas.
- [x] 22 testes aprovados; interações visuais conferidas com dados temporários em 2122 e 390; webhook rejeita assinatura ausente (401) e verificação inválida (403); build OK.
- [ ] Ativar IA/perfis — aplicar docs/migrations/20261129_instagram_direct.sql no banco externo e configurar/assinar webhook Instagram na Meta após publicação; não há acesso SQL externo disponível.
- [ ] Validar envio automático e leitura de perfil com conta Instagram real — sessão externa do proprietário indisponível; testes visuais usaram dados temporários, não autorização real.

## Instagram e dashboard — organização
- [x] Renomear Métricas para Configurações e concentrar ali a conexão do Instagram.
- [x] Renomear Direct, trocar ícones e ampliar o chat sem controles de conexão/atualização.
- [x] Distribuir a atividade recente até o fim do card; quatro testes do Instagram aprovados e entrada conferida em computador/celular.
- [ ] Conferir o chat e o dashboard com dados reais — acesso à sessão externa do proprietário indisponível neste teste.

## Conversas e Instagram — novembro
- [x] Implementar remoção de notificações ao abrir a conversa, inclusive pelo aviso; teste de leitura e recuperação aprovado.
- [x] Explicar falhas de anexos em popup, inclusive recusa posterior da Meta, e validar limites e formatos.
- [x] Fixar conversas localmente por usuário e filtrar Todos / IA / Pendente com pesquisa no filtro.
- [x] Mover Direct e Métricas para Instagram abaixo de WhatsApp, sem exemplos fictícios; permissões antigas preservadas.
- [x] Implementar conexão persistente do Instagram com token criptografado; 17 testes aprovados no total.
- [ ] Ativar persistência do Instagram — aplicar docs/migrations/20261129_instagram_conexoes.sql no banco externo; sem acesso SQL externo disponível.
- [ ] Validar conversa, fixação, popup e login do Instagram com dados reais — sessão externa indisponível; navegador conferiu somente redirecionamento seguro para entrada, sem erros em computador e celular.

- [x] Ajustar o destinatário do Direct e solicitar a permissão de envio ao reconectar o Instagram.
- [x] Renomear Modelos para Templates e dividir a criação em configurações e corpo da mensagem, com botões e prévia.
- [x] Reduzir o espaço acima e abaixo da faixa de números no WhatsApp.
- [x] Aumentar os ícones do menu lateral quando recolhido.
- [x] Aplicar os fundos enviados na conversa conforme o tema e mostrar o horário da última mensagem na lista.

- [x] Deixar o padrão de fundo do chat em 15% no tema claro e 75% no tema escuro.
- [x] Padronizar as páginas do painel na largura disponível.
- [x] Atualizar números automaticamente e confirmar exclusão dentro do painel.
- [x] Consultar verificação da Meta e ativar números verificados automaticamente, com 6 testes aprovados.
- [x] Modelos filtrados pelo número selecionado, usando a conta comercial da Meta.
- [x] Nome opcional no cadastro/edição e exibido em Números, WhatsApp e Modelos.
- [x] Adicionar lead nos menus de três pontos do WhatsApp, ligação e reunião.
- [x] Testes de nomes e filtro da Meta aprovados; tela de entrada sem erros.
- [ ] Aplicar a coluna `whatsapp_numeros.nome` no banco externo — depende de execução do SQL pelo proprietário.
- [ ] Conferir os menus com conta autenticada e reunião real — sessão externa não disponível neste teste.
- [x] Dar mais respiro acima da faixa de números e fazer o selo vermelho de contagem aparecer inteiro.
- [x] Assinar as mensagens da IA com o nome atual do assistente no topo da mensagem, lido na hora do envio.
- [x] Criar assistente em 4 etapas + guia Capturas + melhorar/gerar/exportar prompt
- [x] Página E-mails com remetente, cotas, avisos e conexão de SMTP; avisos saíram de Configurações
- [ ] Conectar o domínio omniasyn.com como remetente — sem isso nenhum e-mail automático sai

- [x] Reorganizar o menu: Leads e E-mails em Plataforma, "Outros" virou Gestão, Ganhe conosco oculto só no menu.

- [x] Página E-mails reduzida a 2 notificações (reunião com cliente, métricas para o dono) + aviso de marketing por e-mail; 4 testes aprovados.

## Direct — chegada de mensagens e falhas da IA
- [x] Atualizar a cada 5 segundos, reaproveitar usuário salvo e cache de campos opcionais recusados pela Meta.
- [x] Assinatura de aplicativo e Página ativada e confirmada na Meta; histórico busca o contato correto sem user_id inválido, mantendo pausas manuais e tolerando atraso da Graph.
- [x] Aviso vermelho para falhas de API/IA, configuração e recebimento; explicar pausa humana na conversa.
- [x] Testes de resposta, recusa, limite, pausa, estado e conexão aprovados; diagnóstico da assinatura real retorna sem aviso.
- [ ] Confirmar nova resposta no Direct real após publicação — precisa de nova mensagem e IA ativada na conversa; sessão externa não disponível para verificação pela interface.
- [x] Editor do assistente guarda na tela o que foi salvo antes de recarregar a lista.

## Reuniões — dados do cliente, consulta e lembretes
- [x] Aviso de excluir conversa do Direct aparece na parte de baixo.
- [x] IA só marca com nome, número e e-mail; dados guardados na reunião; consulta de agendamentos do cliente.
- [x] Lembrete por WhatsApp com modelo criado automaticamente ao conectar a conta.
- [ ] Ativar consulta e lembretes — aplicar docs/migrations/20261208_reunioes_clientes.sql no banco externo e publicar.
- [x] Lembrete por e-mail ligado ao mesmo momento do lembrete do WhatsApp.

## Equipe — convites e recuperação
- [x] Exigir e-mail e WhatsApp e substituir senha provisória por link de ativação.
- [x] Gerar novo link de senha e permitir envio WhatsApp somente com template aprovado; testes de criação/aprovação aprovados.
- [x] Envio de convite por e-mail liberado no pop-up.
- [ ] Conferir o botão de e-mail do convite pela tela com conta real — precisa de publicação e de um colaborador pendente.
- [x] Onze testes passaram; cadastro, renovação, criação e redefinição de senha e rejeição de link usado conferidos no computador e celular com contas temporárias externas, removidas após os testes.
- [ ] Conferir envio real do convite WhatsApp — depende de número conectado com template aprovado e destinatário autorizado para teste.

## Comece por aqui — primeiros passos
- [x] Página própria com seis passos (canais, assistente, agenda, equipe, faturamento, primeiro teste) e botão verde ao lado do sino; colaborador vê só os passos liberados.

## Atendimento — encerrar no Instagram e fila por canal
- [x] Botão Finalizar no Direct com confirmação, aviso ao cliente e IA religada para a próxima mensagem.
- [x] Botão verde com bolinha e número separados para WhatsApp e Instagram, e ícone do canal em cada contato.
- [ ] Conferir o encerramento em uma conversa real do Instagram — precisa de conta conectada e contato dentro do prazo de resposta da Meta.

## Equipe — convite e nome nas mensagens
- [x] Botões de envio por WhatsApp e por e-mail com a mesma cor no convite.
- [x] E-mail de convite mostra o e-mail cadastrado e o link para salvar a senha.
- [x] Opção "Nome no topo das mensagens" no cadastro do colaborador, ativa por padrão.
- [ ] Permitir desligar o nome de um colaborador — aplicar docs/migrations/20261210_equipe_assinar_nome.sql no banco externo.
- [x] Nome no começo das mensagens também no Instagram: respostas da IA (opção do assistente) e da equipe (opção do cadastro).
- [ ] Conferir o nome em uma conversa real do Instagram — precisa de conta conectada e contato dentro do prazo de resposta da Meta.

## IA reserva — ChatGPT
- [x] Campo "ChatGPT (reserva)" em Integrações e resposta automática pelo ChatGPT quando o Gemini falha, no WhatsApp e no Instagram.
- [ ] Liberar o salvamento da chave — aplicar docs/migrations/20261210_chave_openai.sql no banco externo.
- [ ] Conferir uma resposta real pela reserva — precisa de uma chave da OpenAI salva e do Gemini indisponível.

## Instagram — várias contas e limite do plano
- [x] Conexão preparada para várias contas por usuário, com seletor no topo de Direct, Métricas e Configurações quando houver mais de uma.
- [x] Plano de R$ 250 limitado a 1 conta do Instagram, com aviso ao tentar conectar outra.
- [ ] Liberar mais de uma conta no banco — aplicar docs/migrations/20261210_instagram_varias_contas.sql no banco externo (necessário só quando o limite passar de 1).

## Facebook Messenger
- [x] Adicionar páginas, conexão, conversas, métricas e IA com isolamento por dono/Página.
- [x] Testes de filtros, pausa, resposta, conclusão, transferência, duplicidade e permissões; chat e diálogo conferidos em computador/celular com dados locais, webhook inválido recusado.
- [ ] Conferir resposta pela interface com Página real — sessão externa e autorização da Página indisponíveis.
- [ ] Ativar tabelas externas e webhook da Meta — depende da configuração externa.

## Conexão com assistentes (Claude)
- [x] Endereço de conexão protegido por login, tela de autorização e 14 ferramentas (conversas, envio, IA, leads, agenda, equipe, assistentes, publicações) com motivos de erro em português.
- [x] Seção Conexão MCP em Configurações, com endereço copiável, guia Claude/Cursor, JSON e catálogo das 14 ferramentas; cópia e apresentação conferidas isoladamente no computador e celular.
- [ ] Conferir a seção dentro da página com sessão externa real — a sessão do titular não está disponível no ambiente de teste.
- [ ] Ativar o servidor de autorização (OAuth 2.1 com registro dinâmico) no projeto externo de login — depende do dono no painel do Supabase externo.
- [ ] Testar a conexão real pelo Claude após a ativação e a publicação.
- [ ] Assistente da Omniasyn consultar sistemas do cliente (MCP externo) — segunda etapa, ainda não iniciada.
- [ ] Envio de modelo do WhatsApp por contato individual pelo assistente — hoje só explica e lista os modelos aprovados.

## Anúncios Meta — páginas para aprovação
- [x] Criar em Em breve as páginas Métricas, Origem dos leads, Públicos e Gestão de anúncios, sem dados simulados.
- [x] Mapear as quatro páginas à permissão de equipe Anúncios Meta.
- [x] Navegação entre quatro páginas, guia e apresentação no computador/celular conferidos isoladamente; sessão real do titular indisponível.
- [ ] Concluir login e operações reais para o vídeo de aprovação — aplicativo Meta atual escolhido; tabela ausente confirmada (PGRST205), aguarda execução externa e autorização dos ativos.
- [ ] Gravar um fluxo reproduzível de cada permissão somente após testar a integração real; não usar simulações como comprovação.

- [x] Aplicativo Meta atual escolhido; login com estado criptografado, consultas reais de contas/métricas/campanhas/públicos e pausa confirmada preparados.
- [ ] Ativar docs/migrations/20261217_meta_marketing.sql no banco externo e registrar o retorno https://app.omniasyn.com/meta-metricas no aplicativo Meta — depende do titular.
- [ ] Atribuição de anúncios às conversas, criação/sincronização de públicos e gestão de orçamento — não implementadas nesta preparação; não gravar como funções disponíveis.

## Pausa da IA no WhatsApp
- [x] IA pausada (equipe, botão, transferência, conclusão ou menu) só volta ao finalizar ou após 12h sem mensagens; mensagem de finalização devolve a conversa à IA.
- [x] Ativar docs/migrations/20261222_mensagem_finalizacao.sql no banco externo.
- [ ] Publicar para a correção chegar aos clientes — depende do titular.

## Publicações por rede e conta — servidor
- [x] Um destino por conta (formato, legenda, horário, limite, falha e repetição próprios), fila revezada entre clientes e arquivos excluídos após o recebimento pela Meta; 29 testes sobre Postgres local com Meta simulada.
- [x] Permissão de colaborador conferida no servidor e senha da rotina retirada do repositório.
- [ ] Trocar a senha exposta da rotina (DISPAROS_CRON_SECRET e agendamento do banco) — depende do titular.
- [x] Ativar docs/migrations/20261223_publicacoes_redes.sql no banco externo.
- [ ] Testar uma publicação real no Instagram — depende do titular.
- [ ] Tela com seções por conta, prévia, edição e calendário.
- [ ] Publicar no Facebook e no TikTok — exige permissões das plataformas e envio próprio.
