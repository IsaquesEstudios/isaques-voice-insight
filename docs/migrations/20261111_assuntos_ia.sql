-- Rodar no banco externo (SQL Editor). Assuntos da IA: só o assunto da conversa vai para o Gemini.
ALTER TABLE public.whatsapp_ai_agents
  ADD COLUMN IF NOT EXISTS assuntos jsonb NOT NULL DEFAULT '[]'::jsonb;
