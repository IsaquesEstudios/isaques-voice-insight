-- Executar no banco EXTERNO da aplicação, onde fica instagram_conexoes.
-- Publicações agendadas do Instagram (foto, carrossel, Reels e Story). Só o servidor acessa a tabela.
CREATE TABLE IF NOT EXISTS public.instagram_postagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  ig_id text NOT NULL,
  tipo text NOT NULL,
  legenda text NOT NULL DEFAULT '',
  midias jsonb NOT NULL DEFAULT '[]'::jsonb,
  opcoes jsonb NOT NULL DEFAULT '{}'::jsonb,
  agendado_para timestamptz NOT NULL DEFAULT now(),
  -- agendado -> preparando -> processando -> publicando -> publicado | erro
  status text NOT NULL DEFAULT 'agendado',
  etapa jsonb,
  tentativas integer NOT NULL DEFAULT 0,
  erro text,
  aviso text,
  media_id text,
  permalink text,
  publicado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.instagram_postagens TO service_role;
REVOKE ALL ON public.instagram_postagens FROM anon, authenticated;
ALTER TABLE public.instagram_postagens ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS instagram_postagens_dono ON public.instagram_postagens (user_id, ig_id, agendado_para DESC);
CREATE INDEX IF NOT EXISTS instagram_postagens_fila ON public.instagram_postagens (status, agendado_para);
NOTIFY pgrst, 'reload schema';
