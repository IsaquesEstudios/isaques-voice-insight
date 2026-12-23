-- Executar no banco EXTERNO da aplicação. Pode ser executado mais de uma vez.
-- Totais do painel sem o limite de 1.000 linhas, avisos por e-mail e backup semanal de mensagens.
-- Só acrescenta: nada existente é alterado ou apagado. Só o servidor acessa.

-- 1) Preferências da tela E-mails (sem linha = tudo ligado) -----------------
create table if not exists public.email_preferencias (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reuniao boolean not null default true,
  metricas boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 2) Resumo semanal: uma linha por conta e semana, para nunca repetir -------
create table if not exists public.metricas_envios (
  user_id uuid not null references auth.users(id) on delete cascade,
  semana date not null,
  status text not null default 'enviando' check (status in ('enviando', 'enviado', 'falhou', 'ignorado')),
  tentativas integer not null default 1,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, semana)
);

-- 3) Backup semanal: planilha compactada com as mensagens da semana ---------
create table if not exists public.whatsapp_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semana date not null,
  status text not null default 'gerando' check (status in ('gerando', 'pronto', 'falhou')),
  mensagens integer not null default 0,
  bytes integer not null default 0,
  conteudo text,
  tentativas integer not null default 1,
  atualizado_em timestamptz not null default now(),
  unique (user_id, semana)
);

-- 4) Totais do período ------------------------------------------------------
create or replace function public.painel_whatsapp(p_user_id uuid, p_desde timestamptz, p_ate timestamptz default now())
returns jsonb language sql stable set search_path = public as $$
  with m as (
    select (criado_em at time zone 'UTC')::date as dia, count(*) as total, count(*) filter (where direcao = 'entrada') as recebidas
      from public.whatsapp_mensagens
     where user_id = p_user_id and criado_em >= p_desde and criado_em < p_ate
     group by 1
  ), c as (
    select count(*) filter (where ultima_em >= p_desde and ultima_em < p_ate) as periodo,
           count(*) filter (where ultima_em >= now() - interval '24 hours') as ativas,
           coalesce(sum(nao_lidas), 0) as nao_lidas
      from public.whatsapp_conversas where user_id = p_user_id
  )
  select jsonb_build_object(
    'mensagens', coalesce((select sum(total) from m), 0),
    'recebidas', coalesce((select sum(recebidas) from m), 0),
    'por_dia', coalesce((select jsonb_object_agg(dia, total) from m), '{}'::jsonb),
    'conversas', c.periodo, 'ativas', c.ativas, 'nao_lidas', c.nao_lidas) from c
$$;

create or replace function public.painel_tokens_ia(p_user_id uuid, p_desde timestamptz)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'total', coalesce(sum(total_tokens), 0), 'prompt', coalesce(sum(prompt_tokens), 0),
    'output', coalesce(sum(output_tokens), 0), 'cached', coalesce(sum(cached_tokens), 0), 'respostas', count(*))
    from public.whatsapp_ai_runs
   where user_id = p_user_id and created_at >= p_desde and total_tokens is not null
$$;

create or replace function public.ultimas_saidas_whatsapp(p_user_id uuid, p_conversas uuid[])
returns table (conversa_id uuid, criado_em timestamptz) language sql stable set search_path = public as $$
  select m.conversa_id, max(m.criado_em) from public.whatsapp_mensagens m
   where m.user_id = p_user_id and m.conversa_id = any (p_conversas) and m.direcao <> 'entrada'
   group by m.conversa_id
$$;

-- 5) Reservas: cada chamada entrega no máximo uma conta, sem repetir --------
-- "security definer" porque o servidor não lê auth.users; só ele pode executar (permissões no fim).
create or replace function public.metricas_reservar(p_semana date, p_inicio timestamptz, p_fim timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  update public.metricas_envios e set status = 'enviando', tentativas = e.tentativas + 1, atualizado_em = now()
   where (e.user_id, e.semana) in (
     select x.user_id, x.semana from public.metricas_envios x
      where x.semana = p_semana and x.status in ('enviando', 'falhou') and x.tentativas < 3 and x.atualizado_em < now() - interval '10 minutes'
      limit 1 for update skip locked)
  returning e.user_id into v;
  if v is not null then return v; end if;
  insert into public.metricas_envios (user_id, semana)
  select u.id, p_semana from auth.users u
   where exists (select 1 from public.whatsapp_mensagens m where m.user_id = u.id and m.criado_em >= p_inicio and m.criado_em < p_fim)
     and not exists (select 1 from public.metricas_envios x where x.user_id = u.id and x.semana = p_semana)
     and not exists (select 1 from public.email_preferencias p where p.user_id = u.id and not p.metricas)
   limit 1
  on conflict do nothing returning user_id into v;
  return v;
end $$;

create or replace function public.backup_reservar(p_semana date, p_inicio timestamptz, p_fim timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  update public.whatsapp_backups b set status = 'gerando', tentativas = b.tentativas + 1, atualizado_em = now()
   where b.id in (
     select x.id from public.whatsapp_backups x
      where x.semana = p_semana and x.status in ('gerando', 'falhou') and x.tentativas < 3 and x.atualizado_em < now() - interval '10 minutes'
      limit 1 for update skip locked)
  returning b.user_id into v;
  if v is not null then return v; end if;
  insert into public.whatsapp_backups (user_id, semana)
  select u.id, p_semana from auth.users u
   where exists (select 1 from public.whatsapp_mensagens m where m.user_id = u.id and m.criado_em >= p_inicio and m.criado_em < p_fim)
     and not exists (select 1 from public.whatsapp_backups x where x.user_id = u.id and x.semana = p_semana)
   limit 1
  on conflict do nothing returning user_id into v;
  -- Guarda as 12 semanas mais recentes.
  if v is not null then delete from public.whatsapp_backups where user_id = v and semana <= p_semana - 84; end if;
  return v;
end $$;

do $$
declare t text; f regprocedure;
begin
  foreach t in array array['email_preferencias', 'metricas_envios', 'whatsapp_backups'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('painel_whatsapp', 'painel_tokens_ia', 'ultimas_saidas_whatsapp', 'metricas_reservar', 'backup_reservar')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
