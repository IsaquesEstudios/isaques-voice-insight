ALTER TABLE public.whatsapp_ai_agents
  ADD COLUMN IF NOT EXISTS retorno_ausencia boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retorno_horas jsonb NOT NULL DEFAULT '[]'::jsonb;
