# Ajustes: leitura ao abrir conversa, IA padrão e fim do ciclo de 24h

## 1. Abrir a conversa já remove a notificação
- Ao clicar em uma conversa, ela é marcada como lida na hora: o contador da conversa, o contador do número, o sino e o título da aba zeram imediatamente, sem esperar uma nova busca.
- Hoje a marcação só acontece quando as mensagens são buscadas de novo. Se a conversa já estava guardada na tela, a busca não se repete e a notificação continua.

## 2. Botão "Atender todos por IA" no assistente
- Na edição do assistente de WhatsApp (Assistentes Virtuais > WhatsApp), adicionar um botão liga/desliga: "Atender automaticamente todos os contatos".
- Ligado (padrão): toda conversa nova começa com a IA ativa.
- Desligado: as conversas novas começam com a IA desligada, e a equipe ativa a IA por conversa no botão "IA".
- Conversas em que alguém já mexeu no botão "IA" mantêm a escolha feita.

## 3. Fim do ciclo da conversa e volta da IA
- O ciclo termina quando alguém clica em "Finalizar" (já devolve à IA hoje) ou quando passam 24h desde a última mensagem.
- Na primeira mensagem do cliente depois de 24h sem conversa, o atendimento manual é desfeito e a IA volta a atender, desde que o botão do item 2 esteja ligado. Se estiver desligado, a conversa volta ao padrão: IA desligada.
- A IA já trata essa mensagem como uma conversa nova, com saudação.

## Detalhes técnicos
- Item 1: nova função `marcarConversaLida` (zera `nao_lidas` no banco externo) chamada no clique da conversa em `whatsapp.tsx`. Atualizar na hora os dados da lista de conversas e das contagens já guardados na tela.
- Item 2: nova coluna `auto_atender boolean default true` em `whatsapp_ai_agents` (SQL em `docs/migrations/` para aplicar no banco externo; o sistema continua funcionando sem a coluna e trata como ligado). Adicionar o campo em `agentSchema` e no salvar/listar de `whatsapp-ai.functions.ts`, mais o botão em `whatsapp-agents-section.tsx`. No webhook (`responderComIa`), quando não houver controle da conversa e `auto_atender = false`, pular a resposta. O botão "IA" da conversa reflete esse padrão.
- Item 3: no webhook, antes de chamar a IA, comparar a mensagem anterior da conversa. Se ela tiver mais de 24h, gravar `manual_takeover = false` e `atendente_membro_id = null` no controle (ou aplicar o padrão do assistente).
