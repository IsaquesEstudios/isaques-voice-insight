ALTER TABLE public.whatsapp_ai_agents
  ADD COLUMN IF NOT EXISTS retorno_ausencia boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retorno_horas jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Retornos já enviados por conversa (evita repetir o mesmo horário)
CREATE TABLE IF NOT EXISTS public.whatsapp_retornos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  conversa_id uuid NOT NULL REFERENCES public.whatsapp_conversas(id) ON DELETE CASCADE,
  horas integer NOT NULL,
  referencia timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'enviando',
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversa_id, horas, referencia)
);
GRANT ALL ON public.whatsapp_retornos TO service_role;
ALTER TABLE public.whatsapp_retornos ENABLE ROW LEVEL SECURITY;
