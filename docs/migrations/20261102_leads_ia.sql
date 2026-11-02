-- Rodar no banco externo: leads passam a ser criados pelos atendentes de IA.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS dados jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS agente_id uuid;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS agente_nome text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS conversa_id text;
CREATE INDEX IF NOT EXISTS leads_user_agente_idx ON public.leads (user_id, agente_id);
CREATE INDEX IF NOT EXISTS leads_user_email_idx ON public.leads (user_id, email);
