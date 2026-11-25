# Verificação automática de conversas sem resposta (rede de segurança)

## O que muda para você
A cada 5 minutos, o sistema procura conversas das **últimas 24 horas** em que a última mensagem é do cliente, há pelo menos 2 minutos, sem resposta da IA. Responde usando **o mesmo prompt, o mesmo histórico e as mesmas regras** do atendimento normal. Nada no prompt do cliente nem no sistema muda.

## Quando a verificação NUNCA responde
- Conversa **redirecionada para humano** (transbordo ou pedido de atendente).
- IA **pausada manualmente** na tela da conversa.
- Equipe falou **pelo celular** nas últimas 6 horas.
- Conversa tratada por um **Fluxo** do WhatsApp.
- Mensagem fora da **janela de 24h** do WhatsApp.
- Número sem assistente ou sem chave do Gemini.
- Mensagem já **respondida** (`completed`) ou em resposta iniciada há menos de 5 minutos.

Runs `skipped`, `failed` ou `processing` há mais de 5 minutos contam como **não respondidos**. Os `processing` travados são marcados `failed` (timeout) antes da decisão.

## Situação do atendimento (novo campo na conversa)
`status_atendimento`: ativo, concluido, encerrado ou humano. É gravado quando a IA conclui, encerra ou transfere, e não depende mais de procurar texto na mensagem.
- **concluido**, **humano** ou **encerrado**: a IA não responde mensagens novas, para a conversa não se estender sem contexto.
- **Reabertura**: 6 horas depois da finalização ou do redirecionamento, a próxima mensagem do cliente reabre a conversa como ativa, e a IA começa um atendimento novo.

## Caminho principal (antes da rede de segurança)
Já aplicados: leitura de respostas com citação, status da Meta separados, todos os itens de `messages[]`, deduplicação pelo id da mensagem.
Falta: **fila por telefone** com agrupamento de 8 a 15 segundos. Mensagens que chegam durante uma resposta são reprocessadas no fim, e nenhuma vira `skipped`.
A recuperação que já roda a cada mensagem nova **continua** por enquanto.

## Alertas e acompanhamento
- Segunda falha na mesma mensagem, ou Gemini sem crédito ou permissão: aviso no sino do painel e mensagem ao número do gestor, com nome e telefone do cliente.
- As conversas mais antigas são atendidas primeiro, até 10 por rodada.
- Cada rodada registra quantas conversas recuperou. O painel mostra o total do dia, que deve cair para perto de zero.

## Detalhes técnicos
- Rota `src/routes/api/public/whatsapp/recuperar-conversas.ts` com segredo no cabeçalho e agendamento a cada 5 min (288 execuções por dia).
- Banco externo: coluna `whatsapp_conversas.status_atendimento` (padrão `ativo`). Tabela `whatsapp_recuperacao_rodadas` (início, fim, recuperadas, erros) com trava de rodada única por expiração. Contador de tentativas em `whatsapp_ai_runs`.
- Fila por telefone: `responderComIa` reprocessa no fim se houver entrada mais nova. A espera passa a ser de 10s.
- Regra "deve recuperar?" em função pura com um teste para cada caso acima.
