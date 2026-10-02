-- Fluxos do WhatsApp, execuções por conversa e avaliações dos atendentes.
-- Rodar no SQL Editor do banco externo (depois de 20261002_equipe.sql).
create table if not exists public.whatsapp_fluxos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  ativo boolean not null default false,
  numeros text[] not null default '{}',      -- phone_number_id dos números
  definicao jsonb not null default '{"nodes":[],"edges":[]}',
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists whatsapp_fluxos_user_idx on public.whatsapp_fluxos(user_id);

create table if not exists public.whatsapp_fluxo_execucoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fluxo_id uuid references public.whatsapp_fluxos(id) on delete set null,
  conversa_id uuid not null,
  no_atual text,
  status text not null default 'ativo', -- ativo | atribuido | finalizado | aguardando_avaliacao | encerrado
  membro_id uuid references public.equipe_membros(id) on delete set null,
  ultimo_wa_message_id text,
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists whatsapp_fluxo_exec_conversa_idx on public.whatsapp_fluxo_execucoes(conversa_id, created_at desc);

create table if not exists public.whatsapp_avaliacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversa_id uuid not null,
  membro_id uuid references public.equipe_membros(id) on delete set null,
  nota int not null check (nota between 1 and 10),
  comentario text,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_avaliacoes_membro_idx on public.whatsapp_avaliacoes(user_id, membro_id);

alter table public.whatsapp_ai_conversation_controls
  add column if not exists atendente_membro_id uuid references public.equipe_membros(id) on delete set null;

grant all on public.whatsapp_fluxos, public.whatsapp_fluxo_execucoes, public.whatsapp_avaliacoes to service_role;
alter table public.whatsapp_fluxos enable row level security;
alter table public.whatsapp_fluxo_execucoes enable row level security;
alter table public.whatsapp_avaliacoes enable row level security;
-- Sem políticas: acesso somente pelo servidor.
