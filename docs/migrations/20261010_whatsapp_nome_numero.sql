-- Executar no banco externo da Omniasyn (chatDb).
-- O nome é local: a sincronização da Meta não deve sobrescrevê-lo.
ALTER TABLE public.whatsapp_numeros
  ADD COLUMN IF NOT EXISTS nome text;