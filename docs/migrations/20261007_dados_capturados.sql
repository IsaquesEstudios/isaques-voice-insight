-- Dados que a IA captura durante a conversa (rodar no banco externo).
alter table public.whatsapp_ai_agents
  add column if not exists capture_fields jsonb not null default '[]'::jsonb;
alter table public.whatsapp_conversas
  add column if not exists dados_capturados jsonb not null default '{}'::jsonb;
notify pgrst, 'reload schema';
