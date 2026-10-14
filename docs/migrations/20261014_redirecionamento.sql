ALTER TABLE public.whatsapp_ai_conversation_controls
  ADD COLUMN IF NOT EXISTS redirecionado_em timestamptz,
  ADD COLUMN IF NOT EXISTS redirecionado_motivo text;
