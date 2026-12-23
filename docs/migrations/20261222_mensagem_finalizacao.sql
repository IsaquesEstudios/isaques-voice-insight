-- Aplicar no banco EXTERNO da aplicação, onde ficam whatsapp_ai_agents.
-- Mensagem enviada ao finalizar o atendimento; quando a equipe a envia, a IA volta a atender a conversa.
alter table public.whatsapp_ai_agents
  add column if not exists mensagem_finalizacao text not null default '';

notify pgrst, 'reload schema';
