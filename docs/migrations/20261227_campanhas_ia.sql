-- Campanhas de ligação feitas pela IA. Pode rodar mais de uma vez. Só acrescenta; só o servidor acessa.
create table if not exists public.voz_campanhas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  linha_id uuid not null,
  proposito jsonb not null,
  conhecimento text not null default '',
  simultaneas smallint not null check (simultaneas between 1 and 2),
  dias smallint[] not null,
  hora_inicio smallint not null check (hora_inicio between 0 and 23),
  hora_fim smallint not null check (hora_fim between 1 and 24),
  tentativas smallint not null check (tentativas between 1 and 3),
  status text not null default 'ativa' check (status in ('ativa', 'pausada', 'concluida')),
  motivo text,
  criada_em timestamptz not null default now(),
  check (hora_fim > hora_inicio)
);
create index if not exists voz_campanhas_conta on public.voz_campanhas (user_id, criada_em desc);
create index if not exists voz_campanhas_ativas on public.voz_campanhas (criada_em) where status = 'ativa';

create table if not exists public.voz_campanha_contatos (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.voz_campanhas(id) on delete cascade,
  ordem integer not null,
  nome text not null default '',
  telefone text not null,
  campos jsonb not null default '{}',
  status text not null default 'pendente' check (status in ('pendente', 'chamando', 'concluido', 'nao_atendeu', 'nao_ligar', 'falhou')),
  tentativas smallint not null default 0,
  proxima_em timestamptz not null default now(),
  tomado_em timestamptz,
  chamada_id uuid references public.voz_chamadas(id) on delete set null,
  unique (campanha_id, telefone)
);
create index if not exists voz_campanha_contatos_fila on public.voz_campanha_contatos (campanha_id, proxima_em) where status in ('pendente', 'chamando');

-- Cada ligação da campanha, inclusive as repetidas, entra no custo dela.
alter table public.voz_chamadas add column if not exists campanha_id uuid references public.voz_campanhas(id) on delete set null;

create or replace function public.voz_campanha_criar(p_user uuid, p_linha uuid, p_nome text, p_proposito jsonb, p_conhecimento text, p_simultaneas int,
  p_dias smallint[], p_hora_inicio int, p_hora_fim int, p_tentativas int, p_contatos jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare c uuid;
begin
  insert into public.voz_campanhas (user_id, linha_id, nome, proposito, conhecimento, simultaneas, dias, hora_inicio, hora_fim, tentativas)
  values (p_user, p_linha, p_nome, p_proposito, p_conhecimento, p_simultaneas, p_dias, p_hora_inicio, p_hora_fim, p_tentativas) returning id into c;
  insert into public.voz_campanha_contatos (campanha_id, ordem, nome, telefone, campos)
  select c, n, coalesce(x->>'nome', ''), x->>'telefone', coalesce(x->'campos', '{}') from jsonb_array_elements(p_contatos) with ordinality t(x, n);
  return c;
end $$;

-- Reserva os próximos contatos dentro das vagas da campanha. A trava na campanha impede duas rotinas de pegarem o mesmo.
create or replace function public.voz_campanha_tomar(p_campanha uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare c public.voz_campanhas; vagas int; r jsonb;
begin
  select * into c from public.voz_campanhas where id = p_campanha and status = 'ativa' for update;
  if c.id is null then return '[]'; end if;
  vagas := c.simultaneas - (select count(*) from public.voz_campanha_contatos where campanha_id = c.id and status = 'chamando');
  if vagas <= 0 then return '[]'; end if;
  with t as (
    update public.voz_campanha_contatos set status = 'chamando', tentativas = tentativas + 1, tomado_em = now(), chamada_id = null
     where id in (select id from public.voz_campanha_contatos where campanha_id = c.id and status = 'pendente' and proxima_em <= now()
                   order by tentativas, ordem limit vagas)
    returning id, nome, telefone, campos, tentativas)
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') into r from t;
  return r;
end $$;

-- Lê o fim das ligações, marca nova tentativa e conclui campanhas sem contatos na fila.
create or replace function public.voz_campanhas_conferir()
returns void language plpgsql set search_path = '' as $$
begin
  -- Reservado e nunca discado (a rotina parou no meio): volta para a fila sem gastar tentativa.
  update public.voz_campanha_contatos set status = 'pendente', tentativas = greatest(0, tentativas - 1)
   where status = 'chamando' and chamada_id is null and tomado_em < now() - interval '5 minutes';
  update public.voz_campanha_contatos t set
    status = case
      when v.resultado = 'nao_ligar' then 'nao_ligar'
      when v.status = 'encerrada' and v.resultado is distinct from 'caixa_postal' then 'concluido'
      when t.tentativas < c.tentativas then 'pendente'
      else 'nao_atendeu' end,
    proxima_em = now() + interval '2 hours'
   from public.voz_chamadas v, public.voz_campanhas c
   where t.status = 'chamando' and v.id = t.chamada_id and c.id = t.campanha_id and v.status <> 'aberta'
     -- O resumo chega alguns segundos depois de desligar; passados 2 minutos, ele não vem mais.
     and (v.status = 'nao_atendida' or v.resultado is not null or v.encerrada_em < now() - interval '2 minutes');
  update public.voz_campanhas c set status = 'concluida', motivo = null
   where c.status = 'ativa' and not exists (select 1 from public.voz_campanha_contatos t where t.campanha_id = c.id and t.status in ('pendente', 'chamando'));
end $$;

create or replace function public.voz_campanhas_listar(p_user uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'criada_em' desc), '[]') from (
    select jsonb_build_object('id', c.id, 'nome', c.nome, 'status', c.status, 'motivo', c.motivo, 'criada_em', c.criada_em, 'dias', c.dias,
      'hora_inicio', c.hora_inicio, 'hora_fim', c.hora_fim, 'total', count(t.id),
      'na_fila', count(t.id) filter (where t.status in ('pendente', 'chamando')),
      'cumpridos', count(t.id) filter (where t.status = 'concluido' and v.resultado = 'cumprido'),
      'custo', coalesce((select sum(l.custo) from public.voz_chamadas l where l.campanha_id = c.id), 0)) x
    from public.voz_campanhas c left join public.voz_campanha_contatos t on t.campanha_id = c.id left join public.voz_chamadas v on v.id = t.chamada_id
    where c.user_id = p_user group by c.id order by c.criada_em desc limit 100) s
$$;

create or replace function public.voz_campanha_contatos_listar(p_user uuid, p_campanha uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'telefone', t.telefone, 'status', t.status, 'tentativas', t.tentativas,
    'proxima_em', t.proxima_em, 'resultado', v.resultado, 'resumo', v.resumo) order by t.ordem), '[]')
  from public.voz_campanha_contatos t join public.voz_campanhas c on c.id = t.campanha_id left join public.voz_chamadas v on v.id = t.chamada_id
  where c.id = p_campanha and c.user_id = p_user
$$;

do $$ declare t text; f regprocedure; begin
  foreach t in array array['voz_campanhas', 'voz_campanha_contatos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'voz\_campanha%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
