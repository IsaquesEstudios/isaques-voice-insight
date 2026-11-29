-- Aplicar no banco EXTERNO que já contém instagram_conexoes e whatsapp_ai_agents.
ALTER TABLE public.instagram_conexoes ADD COLUMN IF NOT EXISTS ia_automatica boolean NOT NULL DEFAULT false;
ALTER TABLE public.instagram_conexoes ADD COLUMN IF NOT EXISTS ia_agent_id uuid;

CREATE TABLE IF NOT EXISTS public.instagram_direct_controles (
  user_id uuid NOT NULL,
  ig_id text NOT NULL,
  igsid text NOT NULL,
  manual boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ig_id, igsid)
);
GRANT ALL ON public.instagram_direct_controles TO service_role;
REVOKE ALL ON public.instagram_direct_controles FROM anon, authenticated;
ALTER TABLE public.instagram_direct_controles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.instagram_contact_profiles (
  user_id uuid NOT NULL,
  ig_id text NOT NULL,
  igsid text NOT NULL,
  dados jsonb NOT NULL,
  avatar_path text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ig_id, igsid)
);
GRANT ALL ON public.instagram_contact_profiles TO service_role;
REVOKE ALL ON public.instagram_contact_profiles FROM anon, authenticated;
ALTER TABLE public.instagram_contact_profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.instagram_direct_ai_runs (
  user_id uuid NOT NULL,
  ig_id text NOT NULL,
  message_id text NOT NULL,
  igsid text NOT NULL,
  status text NOT NULL DEFAULT 'processing',
  reply_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ig_id, message_id)
);
GRANT ALL ON public.instagram_direct_ai_runs TO service_role;
REVOKE ALL ON public.instagram_direct_ai_runs FROM anon, authenticated;
ALTER TABLE public.instagram_direct_ai_runs ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS instagram_direct_ai_runs_contato ON public.instagram_direct_ai_runs (user_id, ig_id, igsid, created_at DESC);
NOTIFY pgrst, 'reload schema';