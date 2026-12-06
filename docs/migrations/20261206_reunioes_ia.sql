-- Reuniões automáticas pela IA (banco externo).
-- Configuração por assistente e proposta de horário pendente por conversa.
alter table public.whatsapp_ai_agents add column if not exists reunioes jsonb;

alter table public.whatsapp_ai_conversation_controls add column if not exists reuniao_proposta timestamptz;
alter table public.whatsapp_ai_conversation_controls add column if not exists reuniao_proposta_em timestamptz;

alter table public.instagram_direct_controles add column if not exists reuniao_proposta timestamptz;
alter table public.instagram_direct_controles add column if not exists reuniao_proposta_em timestamptz;

