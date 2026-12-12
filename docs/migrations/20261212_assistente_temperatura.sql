-- Aplicar no banco EXTERNO da aplicação, onde ficam whatsapp_ai_agents.
alter table public.whatsapp_ai_agents
  add column if not exists temperatura double precision not null default 0.7;

alter table public.whatsapp_ai_agents
  drop constraint if exists whatsapp_ai_agents_temperatura_check;
alter table public.whatsapp_ai_agents
  add constraint whatsapp_ai_agents_temperatura_check
  check (temperatura >= 0 and temperatura <= 1);

notify pgrst, 'reload schema';