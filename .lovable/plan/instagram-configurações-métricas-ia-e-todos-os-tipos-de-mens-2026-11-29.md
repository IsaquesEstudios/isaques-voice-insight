# Instagram: Configurações, Métricas, IA e todos os tipos de mensagem

## 1. Sempre abrir primeiro o chat
- No menu, WhatsApp abre Conversas e Instagram abre Direct (já é assim; mantemos e garantimos).
- Sem número conectado no WhatsApp: a tela de Conversas mostra o aviso "Conecte um número primeiro" com um botão que leva a Números.
- Sem conta conectada no Instagram: o Direct mostra "Conecte seu Instagram primeiro" com um botão que leva a Configurações.
- O aviso só aparece depois que a verificação da conexão terminar, para não piscar outra tela antes.

## 2. Instagram com três páginas: Direct, Métricas, Configurações
- **Métricas**: a página atual (cartões de alcance, interações, seguidores, comentários e tabela de publicações), sem a barra de conexão. Sem conta: aviso para conectar em Configurações.
- **Configurações** (nova página): 
  - Card de conexão: conectar, ver conta conectada, trocar ou desconectar.
  - Card "Atendimento automático por IA": explicação à esquerda; à direita um seletor com as IAs criadas na conta e uma chave Ativo/Pausado. Enquanto ativo, a IA responde todos os contatos (exceto conversas assumidas por humano). Salva na mesma configuração já usada pelo Direct.
- No Direct, o botão "Configurar IA" passa a levar para Configurações (remove o popup duplicado). O controle de IA por conversa continua no Direct.

## 3. Receber e responder qualquer tipo de interação do Direct
Segundo a documentação da Meta, chegam no webhook formatos diferentes de texto. Vamos tratar cada um:

| Tipo recebido | Como aparece na conversa | IA responde? |
|---|---|---|
| Texto | Texto normal | Sim |
| Resposta a Story (`reply_to.story`) | "Respondeu ao seu story" + texto + link do story | Sim, sabendo que é resposta ao story |
| Menção em Story (`story_mention`) | "Mencionou você em um story" | Sim, com agradecimento/abertura |
| Imagem, vídeo, áudio, arquivo | Ícone/miniatura + "Enviou uma imagem/áudio…" | Sim, com o contexto do tipo de mídia |
| Post ou Reel compartilhado (`share`, `ig_reel`, `ig_post`) | "Compartilhou uma publicação" + link | Sim |
| Resposta rápida / botão (`quick_reply`, `postback`) | Texto do botão | Sim |
| Vindo de anúncio (`referral`) | Etiqueta "Veio de anúncio" | Sim |
| Reação (`reaction`) | Emoji na mensagem | Não (não abre conversa) |
| Mensagem apagada / editada / leitura | Atualiza ou ignora | Não |
| Eco (mensagem enviada por você) | Marca atendimento humano | Não |

Tudo continua respeitando a janela de 24h e a regra de atendimento humano.

## 4. Frontend mais rápido e sem "piscar"
- Dados guardados em cache por conta: ao voltar a uma página, os números aparecem na hora e atualizam em segundo plano.
- Métricas: o cabeçalho e o layout ficam fixos; só os cartões de interações e a tabela de publicações recarregam (com indicação discreta), sem esvaziar a tela.
- Troca entre Direct, Métricas e Configurações sem passar por outra tela: o estado da conexão é lido uma vez e compartilhado; enquanto carrega, mostra esqueleto no lugar, não outra página.
- Pré-carregamento das páginas do Instagram e WhatsApp ao passar o mouse nos botões.

## Detalhes técnicos
- Nova rota `src/routes/_authenticated/instagram-configuracoes.tsx`; `instagram-metricas.tsx` vira só métricas; `InstagramNavegacao` com Direct / Métricas / Configurações; `activePaths` do menu e permissões (`src/lib/equipe.ts`) incluem a nova rota.
- `useInstagram` passa a usar `useQuery` com chave estável (`instagram-conexao`), `staleTime`, para status `carregando | conectado | desconectado`; estados vazios só com `desconectado`.
- Métricas via `useQuery(["instagram-metricas", igId])` com `placeholderData` anterior e `staleTime`; nada de `setResumo(RESUMO)` ao recarregar.
- Card de IA reaproveita `configuracaoIaDirect`/`salvarIaDirect` e lista de assistentes existentes; invalida `instagram-direct-config`.
- Webhook `src/routes/api/public/webhooks/instagram.ts`: schema zod ampliado (`attachments[]` com `type` e `payload.url`, `reply_to.story`, `quick_reply`, `referral`, `postback`, `reaction`, `message_edit`, `read`); `instagram-direct-ai.server.ts` converte cada evento num texto descritivo para o histórico e para a IA; reações, leituras e apagadas não disparam resposta. Listagem do Direct mostra rótulos por tipo.
- WhatsApp: estado vazio "Conecte um número primeiro" quando não houver números do dono.
- Testes: um por regra de evento (quais tipos disparam IA e qual texto geram) e um para "IA ativa responde todos exceto em atendimento humano".
