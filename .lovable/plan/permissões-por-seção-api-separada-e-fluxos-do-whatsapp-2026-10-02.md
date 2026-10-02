# Permissões por seção, API separada e Fluxos do WhatsApp

## 1. Permissões da Equipe por seção e função
- Na tela do colaborador, as permissões aparecem só pelo nome das seções do menu:
  - **Ligação**: Ligação, Recepcionista, Campanhas
  - **WhatsApp**: Números de WhatsApp, Modelos, Disparos, Conversas, Fluxos
  - **Outros**: Reunião em vídeo, Assistentes Virtuais, Ganhe conosco, API, Configurações
- Ao marcar uma seção, abrem as caixas das páginas daquela seção. O administrador escolhe quais o colaborador pode usar. Se a seção for desmarcada, as páginas dela também saem.
- O menu e o bloqueio das páginas passam a seguir cada página liberada, e não mais grupos fixos.
- Colaboradores que já existem são convertidos automaticamente para as páginas equivalentes.

## 2. API e Configurações separadas
- Nova página **API** com a chave do Gemini e as outras chaves que hoje ficam em Configurações.
- **Configurações** fica só com perfil e faturamento.
- Ordem no fim do menu Outros: ..., **API** (penúltima), **Configurações** (última).
- Os links e avisos que apontavam para "Configurações → API e chaves" passam a apontar para a página API.

## 3. Fluxos do WhatsApp (editor visual parecido com o n8n)
Nova página **Fluxos** na seção WhatsApp, com uma tela de blocos ligados por setas.

- **Início (fixo):** recebe a mensagem do cliente. Cada fluxo é ativado em um ou mais números.
- **Mensagem automática:** editor de texto limpo, com botões de negrito/título (*), itálico (_), lista (-), tachado (~) e código. O texto é enviado já no formato do WhatsApp, e uma prévia mostra como vai ficar.
- **Redirecionamento por menu fixo:** o administrador cria quantas opções quiser ("1 - Suporte", "2 - Vendas"...). Cada opção leva a um colaborador da Equipe ou segue para o próximo bloco. Se o cliente responder algo inválido, o menu é enviado de novo.
- **Redirecionamento por IA:** pede ao cliente que explique o que precisa. O Gemini lê a resposta, compara com o nome e a função de cada colaborador e escolhe o mais adequado. Ao criar esse bloco, aparece o aviso: "A IA pode cometer erros ao escolher o atendente."
- **Avaliação:** mensagem personalizável e uma nota de 1 a 10. A nota fica salva ligada ao colaborador que fez o atendimento e aparece no cartão dele na página Equipe, com a média.

**Regras de execução, como você escolheu:**
- O fluxo roda **antes** da IA. Quando ele termina, quem assume é o colaborador escolhido. Se o fluxo terminar sem escolher ninguém, a IA vinculada ao número volta a atender.
- Ao ser direcionada, a conversa passa a ser atendida pela pessoa: a IA fica pausada naquela conversa e aparece "Atendente: [nome]" no topo.
- O fluxo só recomeça para o mesmo cliente **depois de "Encerrar atendimento"**. O bloco de Avaliação pode ser enviado automaticamente nesse momento, se estiver no fluxo.
- Cada conversa guarda em que bloco parou, então reenvios da Meta não fazem o bloco ser repetido.

## Detalhes técnicos
- Editor visual com `@xyflow/react`. O fluxo é salvo como JSON (blocos e ligações).
- Novas tabelas no banco externo, criadas por um arquivo SQL que você vai rodar: `whatsapp_fluxos` (dono, nome, ativo, números, JSON), `whatsapp_fluxo_execucoes` (conversa, bloco atual, estado, colaborador atribuído) e `whatsapp_avaliacoes` (conversa, colaborador, nota, comentário). Também entra uma coluna `atendente_membro_id` na tabela de controle das conversas. Todas as tabelas com RLS e acesso só pelo servidor.
- Permissões guardadas como lista de páginas (por exemplo `ligacao.campanhas`). O arquivo `src/lib/equipe.ts` passa a ter grupos e páginas, com conversão das permissões antigas.
- O webhook do WhatsApp verifica primeiro se existe um fluxo ativo para o número. Se a conversa estiver no meio de um fluxo, ele continua o fluxo. Se não, segue para a IA como hoje.
- O redirecionamento por IA usa a chave do Gemini da conta. Sem chave, o bloco avisa no editor e cai no menu fixo.
- Ao encerrar o atendimento, a execução do fluxo é finalizada e a avaliação é disparada, se estiver configurada.
