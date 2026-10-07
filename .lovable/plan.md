# Ajustes de notificações, conversas, assinatura e IA no WhatsApp

## 1. Som só quando a mensagem não está sendo vista
- Não tocar o som quando a mensagem nova chega na conversa que está aberta e o painel está visível e em foco.
- Continua tocando para mensagens de outras conversas, em outras páginas ou quando o painel está em segundo plano.

## 2. Contador no título da aba
- Quando o WhatsApp tiver conversas pendentes, o título da aba mostra o número na frente, por exemplo: "(2) WhatsApp | Omniasyn".
- Some quando não houver pendências. Vale em qualquer página do painel.

## 3. Conversa mais recente sempre no topo
- Ao receber ou enviar uma mensagem, a conversa sobe na hora para o topo da lista.
- A lista é reordenada pela última mensagem também na tela, sem esperar a próxima atualização, e o horário da conversa é atualizado logo após o envio.

## 4. Nome e cargo com inicial maiúscula
- Na primeira linha das mensagens enviadas, o nome da conta ou "Nome - Cargo" sai sempre com a primeira letra de cada palavra em maiúscula (ex.: "*Matteus Silva - Suporte*").

## 5. Comportamento padrão da IA
- Separar as instruções fixas da IA (como ela funciona) das instruções do negócio definidas no painel.
- Instruções fixas passam a explicar:
  - usar como contexto apenas a conversa atual: mensagens das últimas 24h ou desde o último encerramento;
  - o foco é responder às últimas mensagens do cliente, usando o histórico só como apoio;
  - verificar se a dúvida/problema anterior já foi resolvido antes de repetir informações;
  - não repetir saudações nem informações já dadas.
- Encerramento da conversa: quando alguém clica em "Encerrar atendimento" ou quando passam 24h desde a última mensagem. Depois disso, a próxima mensagem começa uma conversa nova (com saudação).
- Corrigir o corte das 24h: hoje ele considera o intervalo entre duas mensagens; passará a descartar também tudo que tiver mais de 24h em relação à mensagem atual.

## Detalhes técnicos
- Som: em `app-sidebar.tsx`, passar a contagem de não lidas como critério (só toca se `totalMensagens` subir, ou se a última entrada não pertencer à conversa aberta e focada). Expor a conversa aberta via uma pequena variável compartilhada (ex.: módulo `whatsapp-ativo.ts` atualizado pela página de conversas) e checar `document.hasFocus()`.
- Título: `useEffect` na barra lateral que prefixa `document.title` com `(n)` e remove o prefixo ao zerar, reaplicando quando a rota muda o título.
- Ordem: em `whatsapp.tsx`, ordenar a lista achatada por `ultima_em` desc e atualizar a conversa no cache ao enviar; no servidor, garantir que todas as gravações de mensagem (webhook, IA, fluxos, disparos, encerramento) atualizem `ultima_em`.
- Assinatura: função de capitalização aplicada em `enviarMensagemWhatsapp` (`src/lib/whatsapp.functions.ts`) antes de montar `*Nome - Cargo*`.
- IA: em `src/lib/whatsapp-ai.server.ts`, reescrever `systemInstruction` com bloco fixo de funcionamento + bloco do negócio; em `src/routes/api/public/webhooks/whatsapp.ts`, filtrar o histórico por janela de 24h a partir da mensagem atual além dos cortes já existentes, e marcar a última mensagem do cliente como foco principal.
