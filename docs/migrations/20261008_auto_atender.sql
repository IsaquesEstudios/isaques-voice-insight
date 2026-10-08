-- Rodar no banco externo: padrão de atendimento automático por assistente.
ALTER TABLE public.whatsapp_ai_agents ADD COLUMN IF NOT EXISTS auto_atender boolean NOT NULL DEFAULT true;
