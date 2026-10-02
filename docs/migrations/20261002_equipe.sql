-- Equipe: colaboradores vinculados à conta de um administrador.
-- Rodar no SQL Editor do banco externo.
create table if not exists public.equipe_membros (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  member_user_id uuid unique references auth.users(id) on delete set null,
  nome text not null,
  funcao text not null,
  email text,
  telefone text,
  permissoes text[] not null default '{}',
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists equipe_membros_owner_idx on public.equipe_membros(owner_id);

grant all on public.equipe_membros to service_role;
alter table public.equipe_membros enable row level security;
-- Sem políticas: acesso somente pelo servidor.
