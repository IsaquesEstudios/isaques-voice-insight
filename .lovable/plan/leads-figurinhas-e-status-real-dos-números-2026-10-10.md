# Leads, figurinhas e status real dos números

## 1. Nova seção "Leads" (menu Outros)
- Página **Leads** com tabela: nome, número, e-mail, WhatsApp, status, anotação, origem (WhatsApp / Ligação / Reunião) e data.
- Busca, filtro por status, editar e excluir. Status padrão: Novo, Em contato, Qualificado, Cliente, Perdido.
- Nenhum campo obrigatório.

## 2. Botão "Salvar como lead" em cada canal
Abre sempre o mesmo popup, já preenchido com o que sabemos:
- **WhatsApp (conversa aberta):** nome do contato e WhatsApp preenchidos. Se o contato já for lead, abre para editar.
- **Ligação (chamada atual):** número de destino preenchido.
- **Reunião em vídeo:** botão direito sobre a tela de um participante → "Salvar como lead", com nome e e-mail preenchidos.
- Campos restantes ficam vazios e opcionais.

## 3. E-mail obrigatório para entrar na reunião
- A tela de entrada de convidados passa a pedir nome **e e-mail** (formato válido). O e-mail fica guardado junto ao participante para o popup de lead.

## 4. Figurinhas no WhatsApp
- Sim, a API oficial entrega figurinhas (imagem WebP). Elas passam a aparecer na conversa como figurinha (pequena, sem balão), e a IA pode "ver" a figurinha como imagem para entender o contexto.

## 5. Status real dos números
- Números que já recebem e enviam mensagens (como o +55 11 98340-4368, conectado pelo WhatsApp Business no celular) passam a aparecer como **Conectado**, sem botões de "Verificar" ou "Ativar".
- Os botões de verificação só aparecem quando a Meta realmente indicar que o número não está conectado.

## Detalhes técnicos
- Nova tabela `leads` no banco externo (user_id, nome, telefone, email, whatsapp, status, anotacao, origem, origem_ref, timestamps; índice único por user_id+whatsapp). SQL em `docs/migrations/20261010_leads.sql` para rodar no banco externo.
- Server fns em `src/lib/leads.functions.ts` com `requireSupabaseAuth` (escopo do proprietário, colaboradores inclusos); permissão de módulo "leads" em `src/lib/equipe.ts`.
- Componente compartilhado `LeadDialog` usado em `whatsapp.tsx`, `ligacao.tsx` e `livekit-meeting-room.tsx` (menu de contexto no tile).
- E-mail do convidado enviado no pedido de entrada e no metadata do participante LiveKit.
- Webhook: tratar `type: "sticker"` como mídia; `numeroAtivo`/UI: `status === CONNECTED` esconde verificação.
