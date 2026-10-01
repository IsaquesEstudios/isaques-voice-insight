-- Rode no SQL Editor do banco externo.
-- Assinaturas (preenchidas automaticamente pelos pagamentos) + programa de afiliados.

create table if not exists public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  stripe_subscription_id text not null unique,
  stripe_customer_id text not null,
  product_id text not null default '',
  price_id text not null,
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  environment text not null default 'sandbox',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_assinaturas_user on public.assinaturas(user_id, environment);

create table if not exists public.afiliado_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  codigo text not null unique,
  rotulo text not null default '',
  cliques integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_afiliado_links_user on public.afiliado_links(user_id);

create table if not exists public.afiliado_indicacoes (
  id uuid primary key default gen_random_uuid(),
  afiliado_user_id uuid not null,
  link_id uuid references public.afiliado_links(id) on delete set null,
  indicado_user_id uuid not null unique,
  indicado_email text,
  indicado_nome text,
  created_at timestamptz not null default now()
);
create index if not exists idx_afiliado_indicacoes_afiliado on public.afiliado_indicacoes(afiliado_user_id);

grant all on public.assinaturas, public.afiliado_links, public.afiliado_indicacoes to service_role;
alter table public.assinaturas enable row level security;
alter table public.afiliado_links enable row level security;
alter table public.afiliado_indicacoes enable row level security;
-- Sem políticas para usuários: acesso somente pelo servidor do painel.

create or replace function public.incrementar_clique_afiliado(_codigo text)
returns void language sql security definer set search_path = public as $$
  update public.afiliado_links set cliques = cliques + 1 where codigo = _codigo;
$$;
grant execute on function public.incrementar_clique_afiliado(text) to service_role;
