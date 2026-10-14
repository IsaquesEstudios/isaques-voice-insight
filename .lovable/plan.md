# Redirecionamento para atendimento humano

## 1. Remover o campo "Não deve"
- Tirar o campo "Não deve" do formulário do assistente.
- Assistentes que já têm algo escrito nele continuam usando esse texto até ele ser apagado (não se perde nada). Os novos ficam só com a "Inteligência".

## 2. A IA decide redirecionar
Novas regras básicas fixas, junto das que já existem:
- Se o cliente perguntar algo que não está na Inteligência e a IA não sabe responder com segurança, ela redireciona (não inventa).
- Se a Inteligência trouxer uma lista de perguntas/tarefas do atendimento e o cliente terminar todas, ela redireciona.
- Se o cliente pedir para falar com uma pessoa, ela redireciona.

Ao redirecionar:
- Envia ao cliente a mensagem padrão: "Vou te transferir para um atendente, só um momento."
- Desliga a IA só naquela conversa (fila de atendimento humano).
- Marca a conversa como "redirecionada", com o motivo resumido.

## 3. Botão flutuante de telefone
- Ícone redondo de telefone fixo no canto inferior direito, em todas as páginas do painel (estilo botão de WhatsApp de site).
- Aparece só quando existe pelo menos uma conversa redirecionada, com o número delas no balão.
- Ao clicar, abre uma pequena lista: contato, motivo e horário; clicar em um item abre a conversa no WhatsApp.
- A conversa sai da contagem quando alguém responde por ela, liga a IA de novo ou finaliza o atendimento.
- Atualiza sozinho a cada poucos segundos e toca o som de notificação quando chega um novo redirecionamento.
- Colaboradores só veem se tiverem acesso ao WhatsApp.

## Detalhes técnicos
- Banco externo: migração `docs/migrations/20261014_redirecionamento.sql` adicionando em `whatsapp_ai_conversation_controls` as colunas `redirecionado_em timestamptz` e `redirecionado_motivo text` (código tolerante enquanto não rodar).
- `whatsapp-ai.server.ts`: regras de redirecionamento no bloco fixo; a IA responde com marcador `[[REDIRECIONAR: motivo]]`, que é removido do texto; quando presente, envia a mensagem padrão em vez da resposta.
- Webhook: ao detectar o marcador, grava `manual_takeover = true`, `redirecionado_em`, `redirecionado_motivo`.
- Limpa `redirecionado_em` ao enviar mensagem manual, ligar a IA ou finalizar (`whatsapp-ai.functions.ts` / `whatsapp.functions.ts`).
- Nova função `listarRedirecionamentos` (escopo do dono) e componente `redirecionamentos-flutuante.tsx` montado no `DashboardShell`, posicionado para não colidir com o player de áudio do centro inferior.
- Remover o campo do formulário em `whatsapp-agents-section.tsx`; validação passa a aceitar `restrictions` vazio/opcional.
