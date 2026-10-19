-- Rodar no banco externo: eventos da Agenda do painel.
CREATE TABLE IF NOT EXISTS public.agenda_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  titulo text NOT NULL,
  descricao text,
  inicio timestamptz NOT NULL,
  fim timestamptz NOT NULL,
  contato text,
  origem text NOT NULL DEFAULT 'manual',
  visto boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agenda_eventos_user_idx ON public.agenda_eventos (user_id, inicio);
GRANT ALL ON public.agenda_eventos TO service_role;
ALTER TABLE public.agenda_eventos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service role manages agenda" ON public.agenda_eventos;
CREATE POLICY "service role manages agenda" ON public.agenda_eventos FOR ALL TO service_role USING (true) WITH CHECK (true);
