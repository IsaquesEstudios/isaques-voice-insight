-- Rodar no banco externo: regra de quando a IA deve transferir para um atendente.
ALTER TABLE public.whatsapp_ai_agents ADD COLUMN IF NOT EXISTS quando_redirecionar text NOT NULL DEFAULT '';
notify pgrst, 'reload schema';
