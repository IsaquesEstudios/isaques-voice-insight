# Criar assistente em etapas

A janela "Criar/Editar assistente" do WhatsApp passa a ser um assistente de 4 etapas, com indicador no topo (1 · 2 · 3 · 4) e botões **Voltar / Próximo**. Na última etapa aparece **Salvar assistente**. Ao editar, dá para pular direto para qualquer etapa clicando no indicador.

## Etapa 1 — Identidade
- **Nome**
- **IA utilizada** (Gemini, como hoje, com o aviso de chave não configurada)
- **Área** — texto livre. Ao clicar no campo, abre uma lista com as áreas já usadas nos seus outros assistentes (Suporte, Vendas, Educação + as que você criou); dá para escolher ou digitar uma nova.
- **Idioma**
- Removidos da tela: Tom, Emojis e Tamanho das respostas (os assistentes atuais continuam funcionando com o valor que já tinham; os novos usam o padrão atual: acolhedor, raramente, médias).

## Etapa 2 — Opções
Dois interruptores, renomeados:
- **IA sempre começar a conversa como ativa**
- **Nome no topo da mensagem**

## Etapa 3 — Dados de captura
- Aviso com o texto: "Essa é uma função que ainda está em **beta**, a ideia é que sua inteligência artificial consiga capturar os dados escolhidos enquanto conversa com o cliente, toda a lista de contato ficará na guia **capturas** que poderá ser encontrada ao clicar em cima da IA."
- Lista de campos + botão **Adicionar campo** (como hoje).

## Etapa 4 — Redirecionamento e inteligência
- **Quando transferir para um atendente** (como hoje).
- **Inteligência** com os botões:
  - **Importar de arquivo** (já existe)
  - **Exportar** — baixa um arquivo .txt com o texto da inteligência.
  - **Melhorar prompt** — a IA reescreve o texto; abre uma prévia lado a lado (atual x melhorado) com um resumo bem curto do que mudou (3 a 5 tópicos). Botões **Usar versão melhorada** / **Manter atual**.
  - **Gerar prompt** — abre um mini formulário sobre o negócio (nome da empresa, o que vende/serviço, público, horário de atendimento, preços/condições, regras e o que a IA não pode fazer, objetivo do atendimento). A IA monta o prompt completo e mostra a prévia antes de aplicar.

## Guia Capturas (nova)
- Ao clicar no card do assistente, abre um painel com as abas **Detalhes** e **Capturas**.
- **Capturas** lista os contatos das conversas atendidas pelos números ligados a esse assistente que tenham dados capturados: nome/telefone do contato, cada campo capturado em coluna e data da última atualização. Com busca e botão para baixar em planilha (.csv).
- Selo "Beta" na aba.

## Detalhes técnicos
- Arquivo principal: `src/components/assistants/whatsapp-agents-section.tsx` (dividido em componentes de etapa no mesmo diretório) e `src/lib/whatsapp-ai.functions.ts`.
- `area`: validador muda de enum para texto (1–60 caracteres). Antes, verificar no banco externo o tipo/restrição da coluna `whatsapp_ai_agents.area`; se houver CHECK/enum, criar SQL em `docs/migrations/` para virar texto. O rótulo do "atendimento encerrado" passa a usar o texto livre quando não houver tradução em `AREA_LABEL`.
- Sugestões de área: derivadas da lista de assistentes já carregada (sem nova consulta).
- Melhorar/Gerar: novas server functions autenticadas usando o Gemini do próprio usuário (mesma chave e cascata de fallback de `whatsapp-ai.server.ts`), retornando `{ texto, resumo[] }` em JSON. Nada é salvo até o usuário aplicar e clicar em Salvar.
- Capturas: nova server function que, com o escopo do proprietário, busca conversas dos números vinculados ao agente com `dados_capturados` não vazio.
- Exportar .txt / .csv: gerado no navegador (Blob + download).
- Tom/emojis/tamanho continuam sendo enviados com o valor existente ao salvar, sem aparecer na tela.
