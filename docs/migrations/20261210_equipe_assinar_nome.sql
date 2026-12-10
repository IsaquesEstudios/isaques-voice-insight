-- Nome do colaborador no topo das mensagens enviadas pelo painel (ativo por padrão).
ALTER TABLE public.equipe_membros ADD COLUMN IF NOT EXISTS assinar_nome boolean NOT NULL DEFAULT true;
