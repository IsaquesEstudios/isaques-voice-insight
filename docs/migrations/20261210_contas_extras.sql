-- Executar no banco EXTERNO da aplicação antes de vender contas extras do Instagram.
-- Preserva todas as conexões e substitui a chave antiga de uma conta por dono.
BEGIN;
ALTER TABLE public.instagram_conexoes DROP CONSTRAINT IF EXISTS instagram_conexoes_pkey;
ALTER TABLE public.instagram_conexoes ADD CONSTRAINT instagram_conexoes_pkey PRIMARY KEY (user_id, ig_id);
CREATE INDEX IF NOT EXISTS instagram_conexoes_ig_idx ON public.instagram_conexoes (ig_id);
CREATE INDEX IF NOT EXISTS instagram_conexoes_page_idx ON public.instagram_conexoes (page_id);

-- O painel verifica esta preparação antes de permitir qualquer cobrança do adicional.
CREATE OR REPLACE FUNCTION public.instagram_multicontas_prontas()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'public.instagram_conexoes'::regclass
      AND c.contype = 'p' AND array_length(c.conkey, 1) = 2
      AND (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = c.conrelid
        AND a.attnum = ANY(c.conkey) AND a.attname IN ('user_id', 'ig_id')) = 2
  );
$$;
REVOKE ALL ON FUNCTION public.instagram_multicontas_prontas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.instagram_multicontas_prontas() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;