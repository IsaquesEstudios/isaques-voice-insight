-- Executar no banco EXTERNO da aplicação, onde ficam facebook_conexoes e assinaturas.
-- Sem credenciais no navegador; somente os servidores autenticados acessam esta tabela.
CREATE TABLE IF NOT EXISTS public.meta_marketing_conexoes (
  user_id uuid PRIMARY KEY,
  token_ciphertext text NOT NULL,
  permissoes jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.meta_marketing_conexoes TO service_role;
REVOKE ALL ON public.meta_marketing_conexoes FROM anon, authenticated;
ALTER TABLE public.meta_marketing_conexoes ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
