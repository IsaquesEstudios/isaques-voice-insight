-- Rodar no banco externo: assinatura do atendente de IA no começo da mensagem.
ALTER TABLE public.whatsapp_ai_agents ADD COLUMN IF NOT EXISTS assinar_nome boolean NOT NULL DEFAULT false;
notify pgrst, 'reload schema';
