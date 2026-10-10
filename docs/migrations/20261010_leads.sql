-- Rodar no banco externo: leads capturados no WhatsApp, Ligação e Reunião.
CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  nome text,
  telefone text,
  email text,
  whatsapp text,
  status text NOT NULL DEFAULT 'novo',
  anotacao text,
  origem text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_user_idx ON public.leads (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_user_whatsapp_idx ON public.leads (user_id, whatsapp);
GRANT ALL ON public.leads TO service_role;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service role manages leads" ON public.leads;
CREATE POLICY "service role manages leads" ON public.leads FOR ALL TO service_role USING (true) WITH CHECK (true);
