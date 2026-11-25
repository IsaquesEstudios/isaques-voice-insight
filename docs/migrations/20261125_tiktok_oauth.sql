-- Executar no banco externo da aplicação. Credenciais são acessíveis somente pelo servidor.
CREATE TABLE IF NOT EXISTS public.tiktok_oauth_sessoes (
  state text PRIMARY KEY,
  user_id uuid NOT NULL,
  opener_origin text NOT NULL,
  redirect_uri text NOT NULL,
  scopes text[] NOT NULL,
  expira_em timestamptz NOT NULL
);
GRANT ALL ON public.tiktok_oauth_sessoes TO service_role;
REVOKE ALL ON public.tiktok_oauth_sessoes FROM anon, authenticated;
ALTER TABLE public.tiktok_oauth_sessoes ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS tiktok_oauth_sessoes_expira ON public.tiktok_oauth_sessoes (expira_em);

CREATE TABLE IF NOT EXISTS public.tiktok_conexoes (
  user_id uuid PRIMARY KEY,
  open_id text NOT NULL,
  display_name text NOT NULL,
  tokens_ciphertext text NOT NULL,
  scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tiktok_conexoes TO service_role;
REVOKE ALL ON public.tiktok_conexoes FROM anon, authenticated;
ALTER TABLE public.tiktok_conexoes ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';