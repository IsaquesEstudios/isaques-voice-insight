-- Rodar no banco externo (SQL Editor).
ALTER TABLE public.whatsapp_ai_agents
  ADD COLUMN IF NOT EXISTS notificar_whatsapp boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notificar_whatsapp_numeros text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS notificar_email boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notificar_emails text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.whatsapp_ai_conversation_controls
  ADD COLUMN IF NOT EXISTS notificado_completo_em timestamptz,
  ADD COLUMN IF NOT EXISTS notificado_transbordo_em timestamptz;
