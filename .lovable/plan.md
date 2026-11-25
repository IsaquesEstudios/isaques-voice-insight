# Verificação automática de conversas sem resposta (a cada 5 minutos)

## O que muda para você
A cada 5 minutos, o sistema procura conversas **de hoje** em que a última mensagem é do cliente e a IA ainda não respondeu há pelo menos 2 minutos. Só responde quando tem certeza de que o atendimento ainda está com a IA.

## Quando a verificação NUNCA responde
- A conversa foi **redirecionada para humano** (transbordo ou pedido de atendente).
- O atendimento foi **concluído** (lead qualificado, despedida enviada).
- A conversa foi **encerrada** ("Atendimento encerrado").
- A IA foi **pausada manualmente** na tela da conversa.
- Alguém da equipe falou **pelo celular** nas últimas 6 horas.
- O número não tem assistente ligado, ou falta a chave do Gemini.
- A mensagem do cliente passou da **janela de 24h** do WhatsApp.
- A conversa já foi tratada por um **Fluxo** do WhatsApp.
- A IA já respondeu ou já está respondendo aquela mensagem (sem respostas duplicadas).

## Leveza para o banco
- Olha só as conversas com movimento **hoje** (horário de Brasília).
- No máximo 10 conversas por rodada; o resto fica para os 5 minutos seguintes.
- Se uma rodada ainda estiver rodando, a próxima não começa ao mesmo tempo.
- Cada mensagem do cliente só é recuperada **uma vez** pela verificação. Se falhar de novo, fica registrada como falha e não entra em repetição.
- Se o Gemini estiver sem crédito ou sem permissão, a verificação pausa e não insiste.

## O que sai
- A recuperação que hoje roda junto com cada mensagem nova sai, para tudo ficar num só lugar e com as mesmas travas.

## Detalhes técnicos
- Nova rota pública `src/routes/api/public/whatsapp/recuperar-conversas.ts`, protegida por segredo, chamada por agendamento de 5 em 5 minutos.
- Consulta: `whatsapp_conversas` com `ultima_em >= início do dia (America/Sao_Paulo)`, última mensagem `direcao = 'entrada'` com mais de 2 min.
- Travas lidas antes de chamar a IA: `whatsapp_ai_conversation_controls` (`manual_takeover`, `redirecionado_em`, motivo "celular" dentro das 6h), última saída contendo "Atendimento encerrado", fluxo ativo em `whatsapp_fluxo_execucoes`, run existente em `whatsapp_ai_runs` (`completed`/`processing`/`skipped`).
- Marca de recuperação única por mensagem (run com status `recovering`), lease em tabela de trava com expiração, e pausa em 402/403.
- Remove `recuperarFalhas()` do webhook; o pedaço reaproveita `responderComIa`, que já respeita as mesmas travas.
- Teste unitário para a regra "deve responder?" com cada caso acima.
