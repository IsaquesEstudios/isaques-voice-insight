-- Consumo de tokens do Gemini por resposta da IA no WhatsApp (aplicar no banco externo).
alter table public.whatsapp_ai_runs add column if not exists prompt_tokens integer;
alter table public.whatsapp_ai_runs add column if not exists output_tokens integer;
alter table public.whatsapp_ai_runs add column if not exists cached_tokens integer;
alter table public.whatsapp_ai_runs add column if not exists total_tokens integer;
create index if not exists whatsapp_ai_runs_user_created_idx on public.whatsapp_ai_runs (user_id, created_at);
