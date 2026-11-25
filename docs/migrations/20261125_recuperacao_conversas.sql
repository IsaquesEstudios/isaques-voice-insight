-- Situação do atendimento na conversa (ativo | concluido | encerrado | humano)
ALTER TABLE public.whatsapp_conversas
  ADD COLUMN IF NOT EXISTS status_atendimento text NOT NULL DEFAULT 'ativo',
  ADD COLUMN IF NOT EXISTS status_atendimento_em timestamptz;

-- Rodadas da verificação automática (monitoramento e trava de rodada única)
CREATE TABLE IF NOT EXISTS public.whatsapp_recuperacao_rodadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iniciada_em timestamptz NOT NULL DEFAULT now(),
  finalizada_em timestamptz,
  recuperadas integer NOT NULL DEFAULT 0,
  erros integer NOT NULL DEFAULT 0,
  observacao text
);
CREATE INDEX IF NOT EXISTS whatsapp_recuperacao_rodadas_idx ON public.whatsapp_recuperacao_rodadas (iniciada_em DESC);
GRANT ALL ON public.whatsapp_recuperacao_rodadas TO service_role;
ALTER TABLE public.whatsapp_recuperacao_rodadas ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.whatsapp_recuperacao_trava (
  id text PRIMARY KEY,
  expira_em timestamptz NOT NULL
);
GRANT ALL ON public.whatsapp_recuperacao_trava TO service_role;
ALTER TABLE public.whatsapp_recuperacao_trava ENABLE ROW LEVEL SECURITY;

-- Mensagens recuperadas por conversa (contagem diária por conta)
ALTER TABLE public.whatsapp_ai_runs
  ADD COLUMN IF NOT EXISTS recuperada_em timestamptz;
CREATE INDEX IF NOT EXISTS whatsapp_ai_runs_status_idx ON public.whatsapp_ai_runs (status, updated_at);
CREATE INDEX IF NOT EXISTS whatsapp_conversas_ultima_em_idx ON public.whatsapp_conversas (ultima_em);
