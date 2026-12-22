# Resposta pelo celular pausa a IA na hora

## O que encontrei nas conversas reais (últimos 14 dias)

Foram 282 respostas pelo celular em 85 conversas. Em 14 delas a IA respondeu quando não devia, em dois padrões:

1. **A IA respondeu a última mensagem mesmo com a equipe já tendo respondido (2 casos).**
   Exemplo: cliente escreveu às 13:29:25, a equipe respondeu pelo celular às 13:29:44 e a IA enviou a resposta dela às 13:29:49.
   Causa: a IA confere a pausa só uma vez, logo depois de gerar o texto. Entre essa conferência e o envio ainda há várias etapas, e o aviso do celular só registra a pausa no fim do processamento dele. Nesse intervalo a resposta escapa.

2. **A IA voltou a responder horas depois, antes das 24h (12 casos).**
   Exemplo: equipe respondeu pelo celular às 14:27, cliente escreveu às 17:29 e a IA respondeu às 20:32, seis horas depois da resposta da equipe.
   Causa: quando o atendimento já estava marcado como concluído pela IA, a resposta pelo celular não é registrada como "equipe assumiu". Vale então a regra de reabertura de 6h do atendimento concluído, e a verificação automática de mensagens sem resposta faz a IA responder a mensagem antiga.

## O que vai mudar

1. **Pausa registrada primeiro.** Ao chegar uma resposta enviada pelo celular, a pausa da IA passa a ser gravada antes de qualquer outra etapa (salvar a mensagem, atualizar a lista).
2. **Conferência imediatamente antes de enviar.** A IA confere a pausa de novo no último instante antes do envio, e também antes de marcar reunião. Se a equipe respondeu, a resposta é descartada e nada é agendado.
3. **Resposta pelo celular sempre conta como "equipe assumiu".** Em atendimento concluído pela IA, a resposta pelo celular passa a valer a mesma regra das demais: a IA só volta ao encerrar o atendimento ou 24h depois da última resposta da equipe. Pausa feita no painel e transferência para atendente continuam como estão.
4. **Mesma conferência nas mensagens automáticas.** A verificação de mensagens sem resposta e o retorno após ausência usam a mesma conferência final antes de enviar.

## Limite que continua existindo

Se a resposta da IA já tiver saído quando o aviso do celular chegar da Meta, não há como cancelar a mensagem. A mudança fecha o intervalo dentro do sistema; o atraso da Meta em avisar fica fora do nosso controle.

## Como vou conferir

- Testes automáticos das regras: celular em atendimento concluído vira pausa de 24h; pausa do painel não é alterada; resposta descartada quando a pausa aparece antes do envio.
- Repetir a consulta das conversas reais depois de alguns dias para confirmar que os dois padrões pararam.

## Detalhes técnicos

- `src/routes/api/public/webhooks/whatsapp.ts`
  - `salvarMensagemCoexistencia`: mover o bloco `pausarIa` para logo após localizar/criar a conversa, antes do `insert` da mensagem.
  - `responderComIa`: manter a conferência após a geração, movê-la para antes de `decidirReuniao`/`registrarReuniao` e repetir a leitura de `manual_takeover` imediatamente antes do `fetch` de envio; em pausa, marcar o run como `skipped`.
- `src/lib/entrada-whatsapp.ts`: `celularPodePausar` passa a receber `redirecionado_em`/`redirecionado_motivo` e devolve também quando converter um atendimento concluído (`MOTIVO_CONCLUIDO`) em pausa de celular (`redirecionado_em: null`, `redirecionado_motivo: "celular"`). Pausa do painel (sem motivo) e transferência seguem intactas.
- `src/lib/recuperacao-regras.ts`: sem mudança de regra; com a conversão acima, `deveRecuperar` e `podeReabrir` já aplicam as 24h.
- `src/lib/whatsapp-retorno.server.ts`: repetir a leitura da pausa imediatamente antes do envio do retorno.
- Testes ao lado dos existentes de `entrada-whatsapp` e `recuperacao-regras`.
- Sem alteração de banco. Instagram e Messenger ficam fora desta mudança.
