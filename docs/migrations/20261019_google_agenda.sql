-- Rodar no banco externo: conexão de cada conta com o Google Agenda.
CREATE TABLE IF NOT EXISTS public.google_calendar_conexoes (
  user_id uuid PRIMARY KEY,
  email_google text,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamptz NOT NULL,
  calendar_id text NOT NULL DEFAULT 'primary',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.google_calendar_conexoes TO service_role;
ALTER TABLE public.google_calendar_conexoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service role manages google" ON public.google_calendar_conexoes;
CREATE POLICY "service role manages google" ON public.google_calendar_conexoes FOR ALL TO service_role USING (true) WITH CHECK (true);
