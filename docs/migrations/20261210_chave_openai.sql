-- Chave reserva do ChatGPT (OpenAI), usada quando o Gemini não responde.
ALTER TABLE public.whatsapp_ai_credentials ADD COLUMN IF NOT EXISTS openai_api_key_ciphertext text;
ALTER TABLE public.whatsapp_ai_credentials ADD COLUMN IF NOT EXISTS openai_api_key_last_four text;
