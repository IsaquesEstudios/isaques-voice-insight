-- Executar no banco EXTERNO da aplicação, onde ficam whatsapp_ai_agents e instagram_conexoes.
CREATE TABLE IF NOT EXISTS public.facebook_conexoes (
  user_id uuid NOT NULL, fb_id text NOT NULL, page_id text NOT NULL, username text NOT NULL,
  token_ciphertext text NOT NULL, ia_automatica boolean NOT NULL DEFAULT false, ia_agent_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, fb_id), CHECK (fb_id = page_id)
);
GRANT ALL ON public.facebook_conexoes TO service_role;
REVOKE ALL ON public.facebook_conexoes FROM anon, authenticated;
ALTER TABLE public.facebook_conexoes ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.facebook_direct_controles (
  user_id uuid NOT NULL, fb_id text NOT NULL, psid text NOT NULL, manual boolean NOT NULL DEFAULT false,
  historico_desde timestamptz, reuniao_proposta timestamptz, reuniao_proposta_em timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, fb_id, psid)
);
GRANT ALL ON public.facebook_direct_controles TO service_role;
REVOKE ALL ON public.facebook_direct_controles FROM anon, authenticated;
ALTER TABLE public.facebook_direct_controles ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.facebook_direct_ai_runs (
  user_id uuid NOT NULL, fb_id text NOT NULL, psid text NOT NULL, message_id text NOT NULL,
  status text NOT NULL DEFAULT 'processing', reply_id text, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fb_id, message_id)
);
GRANT ALL ON public.facebook_direct_ai_runs TO service_role;
REVOKE ALL ON public.facebook_direct_ai_runs FROM anon, authenticated;
ALTER TABLE public.facebook_direct_ai_runs ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS facebook_runs_contato ON public.facebook_direct_ai_runs (user_id, fb_id, psid, created_at DESC);
CREATE TABLE IF NOT EXISTS public.facebook_contact_profiles (
  user_id uuid NOT NULL, fb_id text NOT NULL, psid text NOT NULL, dados jsonb NOT NULL,
  avatar_path text, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, fb_id, psid)
);
GRANT ALL ON public.facebook_contact_profiles TO service_role;
REVOKE ALL ON public.facebook_contact_profiles FROM anon, authenticated;
ALTER TABLE public.facebook_contact_profiles ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
