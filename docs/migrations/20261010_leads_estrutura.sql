-- Rodar no banco externo: etiquetas (status) de leads configuráveis por conta.
CREATE TABLE IF NOT EXISTS public.leads_estrutura (
  user_id uuid PRIMARY KEY,
  status jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.leads_estrutura TO service_role;
ALTER TABLE public.leads_estrutura ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service role manages leads_estrutura" ON public.leads_estrutura;
CREATE POLICY "service role manages leads_estrutura" ON public.leads_estrutura FOR ALL TO service_role USING (true) WITH CHECK (true);
