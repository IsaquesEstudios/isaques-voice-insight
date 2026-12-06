# Agendamento automático pela IA + checagem das funções ativas

## O que o sistema faz hoje (confirmado no código)
- As regras fixas da IA sempre oferecem transferir para atendente e concluir atendimento. Isso continua automático, como hoje.
- A notificação de resumo só sai quando o assistente tem WhatsApp/e-mail de notificação marcados; se não tiver, a IA conclui mas nada é enviado.
- A IA não consulta nem cria compromissos na Agenda. A conexão com o Google já tem permissão de leitura e criação de eventos.

## Objetivo
Regras de sistema (padrão para todos os assistentes, sem mexer no prompt do cliente):
1. Transferir para atendente humano e notificar no painel continuam sempre disponíveis. Já enviar notificação para um número de WhatsApp (ou e-mail) e agendar reuniões só acontecem se o cliente tiver ativado e configurado essas opções.
2. Com "Reuniões automáticas" ativa, a IA entende quando o cliente quer uma reunião, consulta a agenda real, oferece horários livres, pergunta "Posso marcar nossa reunião dia DD/MM às HH:MM?" e só agenda depois que o cliente afirmar o compromisso, com qualquer resposta afirmativa ("sim", "ok", "tá bom", "pode ser", "confirmado" e parecidas). A opção fica na configuração de criação do assistente, na mesma seção das notificações por WhatsApp.
3. O prompt do negócio continua sendo seguido à risca; essas regras apenas definem o que a IA pode ou não fazer. Tudo funciona de forma flexível para qualquer nicho e jeito de trabalhar (reunião, consulta, visita, avaliação etc.), sem roteiro fixo de um segmento.

## Etapas
1. **Configuração por assistente** — na criação/edição do assistente, na mesma seção das notificações por WhatsApp, nova opção "Reuniões automáticas": ativar/desativar, duração da reunião, dias e horário de atendimento, antecedência mínima e intervalo entre reuniões.
2. **Mapa de funções ativas** — antes de cada resposta, o sistema monta quais funções estão de fato disponíveis:
   - Transferência para humano e notificação no painel: sempre ativas.
   - Notificação por WhatsApp/e-mail: opção ligada e número/e-mail preenchido.
   - Agendamento: chave ligada **e** Google Agenda conectado (ou agenda interna, se o dono preferir).
   As instruções de cada marcador só entram no prompt quando a função está ativa. Se a IA mesmo assim devolver um marcador de função desligada, o sistema ignora o marcador e responde normalmente (nunca promete algo que não existe).
3. **Consulta de disponibilidade** — quando o cliente demonstra interesse em reunião, o sistema busca os horários ocupados no Google Agenda (e na agenda interna) dos próximos dias e entrega à IA somente uma lista de horários livres dentro do horário de atendimento.
4. **Confirmação em duas etapas** —
   - A IA propõe um horário com o marcador `[[PROPOR_REUNIAO: AAAA-MM-DD HH:MM]]`; o sistema guarda essa proposta pendente na conversa e envia ao cliente a pergunta de confirmação.
   - Só quando o cliente afirma o compromisso (qualquer resposta afirmativa, não só "sim"), a IA responde com `[[CONFIRMAR_REUNIAO]]`. O sistema confere de novo se o horário continua livre, cria o evento (Google + agenda interna, com nome e telefone do cliente) e só então envia a mensagem de confirmação.
   - Se o horário foi ocupado nesse meio tempo, a IA oferece outro horário em vez de confirmar.
   - Recusa ou mudança de horário descarta a proposta pendente.
5. **Avisos e falhas** — se o Google recusar a criação, o cliente recebe que a equipe vai confirmar o horário, e o dono vê o erro na conversa (balão vermelho já existente). A notificação de atendimento passa a incluir a reunião marcada quando houver.
6. **Canais** — mesmas regras no WhatsApp e no Direct do Instagram.
7. **Testes** — regras automáticas cobrindo: função desligada não aparece nem executa; horários fora do expediente nunca são oferecidos; sem confirmação não há agendamento; horário ocupado na confirmação não gera evento; "sim" ambíguo antes da proposta não agenda.

## Detalhes técnicos
- Novas colunas em `whatsapp_ai_agents` (banco externo): `reunioes_auto` bool, `reuniao_duracao_min`, `reuniao_horarios` jsonb, `reuniao_antecedencia_min`, `reuniao_intervalo_min`. Script em `docs/migrations/`.
- Proposta pendente em `whatsapp_ai_conversation_controls` (`reuniao_proposta_inicio`, `reuniao_proposta_em`), escopada por dono; expira em 24h.
- `src/lib/agenda-ia.server.ts`: `funcoesAtivas(userId, agent)`, `horariosLivres(...)` via Google freeBusy + `agenda_eventos`, `confirmarReuniao(...)` com rechecagem.
- Lógica pura em `src/lib/agenda-ia.ts` (cálculo de horários livres, parse dos marcadores, fuso America/Sao_Paulo) com testes `bun test`.
- `whatsapp-ai.server.ts` e `instagram-direct-ai.server.ts`: regras de sistema montadas a partir de `funcoesAtivas`; filtro de marcadores não permitidos; horários livres entram na orientação final (não quebra cache do prompt).
- `criarGoogle` já lança erro em falha; reutilizado.
- Registro da regra em AGENTS.md.
