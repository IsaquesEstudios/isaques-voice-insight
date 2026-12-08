-- Aplicar no banco EXTERNO.
-- Dados do cliente guardados em cada reunião marcada pela IA (consulta de agendamentos e lembretes).
CREATE TABLE IF NOT EXISTS public.reunioes_clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  canal text NOT NULL,
  contato text NOT NULL,
  nome text,
  telefone text,
  email text,
  inicio timestamptz NOT NULL,
  fim timestamptz NOT NULL,
  agente text,
  lembrete_em timestamptz,
  lembrete_tentativas integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reunioes_clientes_user_inicio_idx ON public.reunioes_clientes (user_id, inicio);
CREATE INDEX IF NOT EXISTS reunioes_clientes_lembrete_idx ON public.reunioes_clientes (inicio) WHERE lembrete_em IS NULL;
GRANT ALL ON public.reunioes_clientes TO service_role;
REVOKE ALL ON public.reunioes_clientes FROM anon, authenticated;
ALTER TABLE public.reunioes_clientes ENABLE ROW LEVEL SECURITY;

notify pgrst, 'reload schema';
