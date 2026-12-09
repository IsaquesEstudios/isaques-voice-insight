# Menu lateral minimalista e sem rolagem desnecessária

## Objetivo
Aplicar o conceito da imagem de referência: Dashboard em destaque, seções retráteis, modo compacto por ícones e abertura apenas do grupo necessário. O menu atualmente mostra todos os itens dos quatro grupos quando expandido e usa rolagem interna; a proposta reduz essa densidade sem remover páginas.

## Nova navegação
- Deixar **Dashboard** como atalho fixo no topo, separado de Plataforma.
- Manter os grupos **Plataforma**, **Redes sociais**, **Gestão** e **Em breve**, com seus itens, ordem e permissões atuais.
- Transformar cada grupo em uma seção retrátil com ícone e seta, abrindo somente um grupo por vez.
- Abrir automaticamente o grupo da página atual; ao navegar para outra seção, mudar o destaque e o grupo aberto.
- Manter **Configurações** no rodapé e o controle de recolher em posição de fácil acesso no cabeçalho.

## Modo compacto
- Conservar a preferência já salva de menu aberto ou recolhido.
- No modo recolhido, mostrar o atalho do Dashboard e um ícone para cada grupo, em vez de todos os destinos em uma longa coluna.
- Ao clicar no ícone de um grupo, abrir sua lista em um painel flutuante ao lado; nomes e foco de teclado continuam disponíveis.
- Reunir no ícone do grupo os avisos de seus itens, preservando a bolinha amarela de mensagens não lidas e os contadores da Agenda.

## Telas pequenas
- Usar as mesmas seções retráteis no painel lateral do celular.
- Fechar o painel depois que um destino for escolhido no celular.
- Eliminar a rolagem no estado recolhido; em uma tela baixa demais para o único grupo aberto, limitar qualquer rolagem à lista, mantendo cabeçalho e rodapé acessíveis.
- Preservar a barra superior como está: usuário, perfil e **Sair** não serão movidos.

## Acabamento e acessibilidade
- Seguir a identidade atual e os tokens do design system, com divisórias discretas, espaçamento compacto e destaque ciano apenas no item ativo.
- Manter a marca Omniasyn e os ícones atuais, sem criar novos ativos.
- Adicionar nomes acessíveis, estados `aria-expanded`, foco visível e operação por teclado nos grupos e painéis flutuantes.

## Escopo técnico
- Concentrar a alteração em `src/components/app-sidebar.tsx`, compondo os primitivos existentes de `src/components/ui/sidebar.tsx`.
- Não alterar rotas, dados, notificações, consultas de mensagens, regras de permissão ou páginas internas.
- Não editar os arquivos do design system nem mover os elementos da barra superior.
- Adicionar um pequeno teste para a regra de abertura do grupo ativo e agregação dos avisos, se essa lógica for extraída para funções locais.

## Verificação
- Conferir no navegador o menu expandido, o modo compacto e o painel do celular.
- Testar uma janela de pouca altura, abertura e fechamento dos grupos, navegação pelo teclado e fechamento após escolher uma página no celular.
- Confirmar que a página atual, os avisos de WhatsApp/Instagram/Agenda e as restrições de colaboradores continuam corretos.
- Executar os testes relacionados e verificar a compilação antes de concluir.
