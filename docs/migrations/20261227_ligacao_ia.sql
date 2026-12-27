-- Ligação feita pela IA: o objetivo e o resultado aparecem no histórico. Pode rodar mais de uma vez.
alter table public.voz_chamadas add column if not exists objetivo text;
alter table public.voz_chamadas add column if not exists resultado text;
alter table public.voz_chamadas add column if not exists resumo text;
notify pgrst, 'reload schema';
