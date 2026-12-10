-- Executar no banco EXTERNO da aplicação.
-- Permite mais de uma conta do Instagram por dono: a chave passa de (user_id) para (user_id, ig_id).
-- As conexões atuais são mantidas. O limite por plano é aplicado pelo painel (LIMITE_INSTAGRAM em src/lib/planos.ts).
ALTER TABLE public.instagram_conexoes DROP CONSTRAINT IF EXISTS instagram_conexoes_pkey;
ALTER TABLE public.instagram_conexoes ADD CONSTRAINT instagram_conexoes_pkey PRIMARY KEY (user_id, ig_id);
CREATE INDEX IF NOT EXISTS instagram_conexoes_ig_idx ON public.instagram_conexoes (ig_id);
CREATE INDEX IF NOT EXISTS instagram_conexoes_page_idx ON public.instagram_conexoes (page_id);
NOTIFY pgrst, 'reload schema';
