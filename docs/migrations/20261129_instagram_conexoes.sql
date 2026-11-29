-- Executar no banco externo da aplicação.
CREATE TABLE IF NOT EXISTS public.instagram_conexoes (
  user_id uuid PRIMARY KEY,
  page_id text NOT NULL,
  ig_id text NOT NULL,
  username text NOT NULL,
  token_ciphertext text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.instagram_conexoes TO service_role;
REVOKE ALL ON public.instagram_conexoes FROM anon, authenticated;
ALTER TABLE public.instagram_conexoes ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';