-- Executar no banco EXTERNO da aplicação. Pode ser executado mais de uma vez. Só acrescenta.
-- Agente de IA que atende a linha. Vazio = instruções e voz salvas antes na própria linha.
alter table public.atendentes_ia add column if not exists id_assistente uuid references public.whatsapp_ai_agents (id) on delete set null;
create index if not exists atendentes_ia_assistente on public.atendentes_ia (id_assistente) where id_assistente is not null;
notify pgrst, 'reload schema';
