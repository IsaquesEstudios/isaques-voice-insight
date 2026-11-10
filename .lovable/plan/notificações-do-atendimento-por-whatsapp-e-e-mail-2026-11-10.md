# Notificações do atendimento por WhatsApp e E-mail

## O que muda para o usuário
Na criação/edição da IA, etapa **2. Opções**, entram dois novos blocos (mesmo estilo de "Retornar contato após ausência"):

**1. Notificar por WhatsApp**
- Chave liga/desliga. Ao ligar, aparece um campo de número (com DDD), com botão **+** para adicionar mais números e lixeira para remover.

**2. Notificar por E-mail**
- Chave liga/desliga. Ao ligar, o primeiro campo já vem preenchido com o e-mail da conta (pode ser alterado). Botão **+** para adicionar outros e-mails.

## Quando a notificação é enviada
| Situação | Conteúdo enviado |
|---|---|
| Cliente respondeu todas as perguntas do script (campos de captura completos) | Nome/telefone do cliente + todos os dados coletados + nome do atendente |
| IA não soube responder, ou cliente pediu atendente humano / não quer mais falar com a IA (o transbordo que já existe hoje) | Telefone do cliente + um resumo curto escrito pela IA explicando o que aconteceu na conversa e o motivo |

- Cada situação notifica **uma única vez por atendimento** (não repete a cada mensagem).
- A notificação do painel (sininho) continua como hoje.
- Falha no envio da notificação nunca atrapalha a resposta ao cliente.

## Limites importantes (Meta)
- WhatsApp só permite mensagem livre se o número que vai receber falou com o seu número nas últimas 24h. Fora disso, é preciso um **modelo aprovado pela Meta**. Plano: criar automaticamente um modelo de notificação ("Novo atendimento: {{1}} ...") e usá-lo quando a janela estiver fechada; até ser aprovado (pode levar até 48h), tentamos a mensagem livre e registramos a falha se a Meta recusar.
- O envio sai do mesmo número de WhatsApp que atendeu o cliente.

## Detalhes técnicos
- Banco externo: novas colunas em `whatsapp_ai_agents`: `notificar_whatsapp bool`, `notificar_whatsapp_numeros text[]`, `notificar_email bool`, `notificar_emails text[]`. Em `whatsapp_ai_conversation_controls`: `notificado_completo_em`, `notificado_transbordo_em` (evita duplicidade). Migração em `docs/migrations/` para rodar no banco externo.
- Wizard (`whatsapp-agent-wizard.tsx`) + `FormState`/salvamento em `assistentes.tsx`: novos campos, validação (número E.164 só dígitos, e-mail válido), padrão = e-mail do dono da conta.
- Novo `src/lib/notificacoes-atendimento.server.ts`: monta a mensagem; resumo do transbordo gerado pelo Gemini a partir das últimas 20 mensagens; envia por WhatsApp (Graph API com a credencial do número) e por e-mail.
- Gatilhos no webhook `src/routes/api/public/webhooks/whatsapp.ts`: (a) no bloco `if (redirecionar)` → transbordo; (b) após a captura de dados em `leads-ia.server.ts`, quando todos os `capture_fields` estiverem preenchidos → completo.
- E-mail: usar o envio de e-mails do app (template React Email "notificacao-atendimento", um destinatário por envio, chave de idempotência por conversa+tipo). Primeiro passo da implementação: conferir se o domínio de e-mail já está configurado; se não estiver, abrir a configuração do domínio antes.
- Testes: regra "todos os campos preenchidos → completo", não duplicar notificação, validação de número/e-mail.
