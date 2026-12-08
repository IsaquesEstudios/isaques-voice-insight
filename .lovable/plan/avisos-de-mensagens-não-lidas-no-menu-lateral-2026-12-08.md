# Avisos de mensagens não lidas no menu lateral

## Objetivo
Mostrar uma bolinha amarela no fim das linhas **WhatsApp** e **Instagram** quando houver mensagens recebidas ainda não abertas. O aviso desaparece ao abrir a conversa e volta se chegar uma mensagem nova.

## Alterações

### WhatsApp
- Substituir o contador verde atual pela bolinha amarela, mantendo a consulta existente de conversas com `nao_lidas > 0`.
- Abrir uma conversa continuará zerando suas mensagens não lidas; quando não houver mais nenhuma pendente, a bolinha some.
- Manter o som e a contagem no título da aba, que já funcionam separadamente.

### Instagram
- Identificar mensagens de clientes ainda não abertas usando as conversas já carregadas do Direct.
- Guardar no navegador a última mensagem lida de cada conversa, separada por usuário conectado e conta do Instagram, sem alterar mensagens na Meta e sem criar migração no banco.
- Ao abrir uma conversa, marcar as mensagens atuais como lidas e apagar a bolinha imediatamente. Uma mensagem nova do cliente reacende o aviso; responder sem abrir não o apaga.
- Ao excluir uma conversa do painel, considerar o histórico atual como lido para não deixar um aviso antigo preso; uma mensagem nova volta a acender normalmente.

### Apresentação e acessibilidade
- Usar o token visual `warning` já existente, com a bolinha alinhada à direita no menu expandido e junto ao ícone quando recolhido.
- Adicionar nome acessível como “Mensagens não lidas no Instagram/WhatsApp”, sem depender somente da cor.
- Respeitar as permissões de cada colaborador e não consultar o Instagram para quem não tem acesso ao Direct.

## Detalhes técnicos
- Atualizar `src/components/app-sidebar.tsx` para os dois indicadores.
- Reutilizar `listarDirectInstagram` e a mesma chave de consulta do Direct, evitando chamadas duplicadas enquanto a página estiver aberta; fora dela, o menu fará a atualização periódica.
- Criar uma regra pequena de leitura do Direct, com armazenamento local e evento de sincronização entre menu e página.
- Ajustar `src/routes/_authenticated/instagram-direct.tsx` apenas nos pontos de abrir e excluir conversa.
- Retornar o identificador do próprio usuário na consulta de conexão do Instagram para isolar corretamente os marcadores locais.

## Verificação
- Testes das regras: sem mensagens, mensagem recebida, abertura da conversa, nova mensagem após leitura, exclusão e separação por usuário/conta.
- Conferir o menu expandido e recolhido e o aparecimento/desaparecimento do aviso em uma conversa real de teste.
- Confirmar que não houve alteração no envio, na IA, nos filtros ou nas permissões.
