-- Aplicar no banco EXTERNO.
-- Horário de corte por contato do Direct: ao excluir a conversa, a IA só lê mensagens posteriores a ele.
alter table public.instagram_direct_controles add column if not exists historico_desde timestamptz;
notify pgrst, 'reload schema';
