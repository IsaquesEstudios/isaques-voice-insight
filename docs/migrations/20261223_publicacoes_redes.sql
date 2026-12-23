-- Executar no banco EXTERNO da aplicação, onde ficam instagram_conexoes, facebook_conexoes e tiktok_conexoes.
-- Publicações em várias redes e contas: cada conta tem seus próprios posts, horários, limites e falhas.
-- Só o servidor acessa estas tabelas. Pode ser executado mais de uma vez.

-- 1) Contas conectadas de todas as redes -----------------------------------
-- Espelho mantido por gatilho; os tokens continuam só nas tabelas de conexão.
create table if not exists public.redes_contas (
  user_id uuid not null references auth.users(id) on delete cascade,
  rede text not null,
  conta_id text not null,
  nome text not null default '',
  ativa boolean not null default true,
  -- Último limite informado pela rede para ESTA conta.
  limite_uso integer,
  limite_total integer,
  limite_horas integer,
  limite_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  primary key (user_id, rede, conta_id),
  constraint redes_contas_rede check (rede in ('instagram', 'facebook', 'tiktok')),
  constraint redes_contas_id check (length(conta_id) between 1 and 200),
  constraint redes_contas_limite check (coalesce(limite_uso, 0) >= 0 and coalesce(limite_total, 0) >= 0)
);

-- 2) Conteúdo: os arquivos compartilhados pelos destinos --------------------
create table if not exists public.publicacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  midias jsonb not null default '[]'::jsonb,
  -- Preenchido quando os arquivos guardados foram liberados para exclusão.
  arquivos_liberados_em timestamptz,
  criado_em timestamptz not null default now(),
  constraint publicacoes_dono unique (id, user_id),
  constraint publicacoes_midias check (case when jsonb_typeof(midias) = 'array' then jsonb_array_length(midias) <= 20 else false end)
);
create index if not exists publicacoes_usuario on public.publicacoes (user_id, criado_em desc);

-- 3) Destinos: uma linha por conta que recebe a publicação ------------------
create table if not exists public.publicacao_destinos (
  id uuid primary key default gen_random_uuid(),
  publicacao_id uuid not null,
  user_id uuid not null,
  rede text not null,
  conta_id text not null,
  tipo text not null,
  legenda text not null default '',
  opcoes jsonb not null default '{}'::jsonb,
  agendado_para timestamptz not null default now(),
  -- agendado -> preparando -> processando -> pronto -> publicando -> publicado
  -- vencido: passou mais de 1h do horário e aguarda confirmação
  status text not null default 'agendado',
  filhos text[] not null default '{}',
  container_id text,
  preparado_em timestamptz,
  -- A rede confirmou que recebeu e processou os arquivos.
  recebido_em timestamptz,
  publicando_em timestamptz,
  tentativas integer not null default 0,
  proxima_em timestamptz,
  reserva uuid,
  reservado_ate timestamptz,
  erro text,
  aviso text,
  avisado_em timestamptz,
  media_id text,
  permalink text,
  publicado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint publicacao_destinos_conteudo foreign key (publicacao_id, user_id) references public.publicacoes (id, user_id) on delete cascade,
  -- A conta precisa ser do mesmo cliente.
  constraint publicacao_destinos_conta foreign key (user_id, rede, conta_id) references public.redes_contas (user_id, rede, conta_id) on delete cascade,
  constraint publicacao_destinos_unico unique (publicacao_id, rede, conta_id),
  constraint publicacao_destinos_formato check (
    (rede = 'instagram' and tipo in ('FOTO', 'CARROSSEL', 'REELS', 'STORY'))
    or (rede = 'facebook' and tipo in ('TEXTO', 'FOTO', 'CARROSSEL', 'VIDEO', 'REELS', 'STORY'))
    or (rede = 'tiktok' and tipo in ('VIDEO', 'FOTO', 'CARROSSEL'))),
  constraint publicacao_destinos_status check (status in ('agendado', 'preparando', 'processando', 'pronto', 'publicando', 'publicado', 'vencido', 'erro')),
  constraint publicacao_destinos_legenda check (rede <> 'instagram' or char_length(legenda) <= 2200),
  constraint publicacao_destinos_opcoes check (jsonb_typeof(opcoes) = 'object'),
  constraint publicacao_destinos_tentativas check (tentativas >= 0),
  constraint publicacao_destinos_processando check (status <> 'processando' or container_id is not null or cardinality(filhos) > 0),
  constraint publicacao_destinos_pronto check (status not in ('pronto', 'publicando') or (container_id is not null and recebido_em is not null)),
  constraint publicacao_destinos_publicado check (status <> 'publicado' or (publicado_em is not null and coalesce(media_id, container_id) is not null)),
  constraint publicacao_destinos_erro check (status not in ('erro', 'vencido') or coalesce(erro, '') <> '')
);
create index if not exists publicacao_destinos_secao on public.publicacao_destinos (user_id, rede, conta_id, agendado_para desc);
create index if not exists publicacao_destinos_fila on public.publicacao_destinos (agendado_para)
  where status in ('agendado', 'preparando', 'processando', 'pronto', 'publicando');
create index if not exists publicacao_destinos_avisar on public.publicacao_destinos (atualizado_em)
  where status in ('erro', 'vencido') and avisado_em is null;
create unique index if not exists publicacao_destinos_media on public.publicacao_destinos (user_id, rede, conta_id, media_id) where media_id is not null;

-- 4) Arquivos guardados até a rede receber ----------------------------------
-- O caminho é único: um arquivo pertence a uma só publicação, e excluir uma não afeta outra.
create table if not exists public.publicacao_arquivos (
  caminho text primary key,
  user_id uuid not null,
  publicacao_id uuid references public.publicacoes (id) on delete set null,
  liberado_em timestamptz,
  tentativas integer not null default 0,
  proxima_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  constraint publicacao_arquivos_dono check (starts_with(caminho, user_id::text || '/agendadas/') and position('..' in caminho) = 0)
);
create index if not exists publicacao_arquivos_publicacao on public.publicacao_arquivos (publicacao_id);
create index if not exists publicacao_arquivos_fila on public.publicacao_arquivos (proxima_em);

-- 5) Contas espelhadas ------------------------------------------------------
create or replace function public.redes_contas_sincronizar() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_rede text := tg_argv[0];
  v_novo jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_antigo jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  if v_antigo is not null and (v_novo is null or v_novo ->> tg_argv[1] is distinct from v_antigo ->> tg_argv[1]
      or v_novo ->> 'user_id' is distinct from v_antigo ->> 'user_id') then
    update public.redes_contas set ativa = false, atualizada_em = now()
      where user_id = (v_antigo ->> 'user_id')::uuid and rede = v_rede and conta_id = v_antigo ->> tg_argv[1];
    -- O que ainda não saiu para de tentar; os arquivos ficam guardados caso a conta volte.
    update public.publicacao_destinos
      set status = 'erro', erro = 'A conta foi desconectada. Conecte novamente e tente de novo.', reserva = null, reservado_ate = null
      where user_id = (v_antigo ->> 'user_id')::uuid and rede = v_rede and conta_id = v_antigo ->> tg_argv[1]
        and status in ('agendado', 'preparando', 'processando', 'pronto');
  end if;
  if v_novo is not null then
    insert into public.redes_contas (user_id, rede, conta_id, nome)
      values ((v_novo ->> 'user_id')::uuid, v_rede, v_novo ->> tg_argv[1], coalesce(v_novo ->> tg_argv[2], ''))
      on conflict (user_id, rede, conta_id) do update set nome = excluded.nome, ativa = true, atualizada_em = now();
  end if;
  return null;
end $$;

do $$
declare c record;
begin
  for c in select * from (values
    ('instagram_conexoes', 'instagram', 'ig_id', 'username'),
    ('facebook_conexoes', 'facebook', 'fb_id', 'username'),
    ('tiktok_conexoes', 'tiktok', 'open_id', 'display_name')) as t(tabela, rede, chave, nome)
  loop
    continue when to_regclass('public.' || c.tabela) is null;
    execute format('drop trigger if exists redes_contas_espelho on public.%I', c.tabela);
    execute format('create trigger redes_contas_espelho after insert or update or delete on public.%I for each row execute function public.redes_contas_sincronizar(%L, %L, %L)',
      c.tabela, c.rede, c.chave, c.nome);
    execute format('insert into public.redes_contas (user_id, rede, conta_id, nome) select user_id, %L, %I, %I from public.%I on conflict (user_id, rede, conta_id) do update set nome = excluded.nome, ativa = true',
      c.rede, c.chave, c.nome, c.tabela);
  end loop;
end $$;

-- 6) Regras de cada destino -------------------------------------------------
create or replace function public.publicacao_destinos_conferir() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.redes_contas c where c.user_id = new.user_id and c.rede = new.rede and c.conta_id = new.conta_id and c.ativa) then
      raise exception 'Conta não conectada.' using errcode = '23514';
    end if;
  else
    if old.status = 'publicado' and new.status <> 'publicado' then
      raise exception 'Uma publicação que já saiu não volta para a fila.' using errcode = '23514';
    end if;
    if (new.publicacao_id, new.user_id, new.rede, new.conta_id) is distinct from (old.publicacao_id, old.user_id, old.rede, old.conta_id) then
      raise exception 'O destino de uma publicação não pode ser trocado.' using errcode = '23514';
    end if;
    new.atualizado_em := now();
  end if;
  return new;
end $$;
drop trigger if exists publicacao_destinos_conferir on public.publicacao_destinos;
create trigger publicacao_destinos_conferir before insert or update on public.publicacao_destinos
  for each row execute function public.publicacao_destinos_conferir();

-- 7) Liberação dos arquivos -------------------------------------------------
-- Assim que TODOS os destinos tiverem sido recebidos pela rede, os arquivos entram na fila de exclusão.
create or replace function public.publicacao_destinos_liberar() returns trigger
language plpgsql set search_path = '' as $$
declare v_id uuid := case when tg_op = 'DELETE' then old.publicacao_id else new.publicacao_id end;
begin
  -- Trava a publicação: dois destinos terminando juntos não podem deixar de se enxergar.
  perform 1 from public.publicacoes where id = v_id for update;
  if not found then return null; end if;
  if not exists (select 1 from public.publicacao_destinos where publicacao_id = v_id) then
    delete from public.publicacoes where id = v_id;
  elsif not exists (select 1 from public.publicacao_destinos where publicacao_id = v_id and recebido_em is null) then
    update public.publicacoes set arquivos_liberados_em = now() where id = v_id and arquivos_liberados_em is null;
    update public.publicacao_arquivos set liberado_em = now(), proxima_em = now() where publicacao_id = v_id and liberado_em is null;
  end if;
  return null;
end $$;
drop trigger if exists publicacao_destinos_liberar on public.publicacao_destinos;
create trigger publicacao_destinos_liberar after update of recebido_em or delete on public.publicacao_destinos
  for each row execute function public.publicacao_destinos_liberar();

create or replace function public.publicacoes_antes_excluir() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.publicacao_arquivos set liberado_em = now(), proxima_em = now() where publicacao_id = old.id and liberado_em is null;
  return old;
end $$;
drop trigger if exists publicacoes_antes_excluir on public.publicacoes;
create trigger publicacoes_antes_excluir before delete on public.publicacoes
  for each row execute function public.publicacoes_antes_excluir();

-- 8) Criação: tudo ou nada --------------------------------------------------
create or replace function public.publicacao_criar(p_user uuid, p_midias jsonb, p_arquivos text[], p_destinos jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid; v_n integer;
begin
  if jsonb_typeof(p_destinos) is distinct from 'array' or jsonb_array_length(p_destinos) not between 1 and 50 then
    raise exception 'Escolha ao menos uma conta.' using errcode = '23514';
  end if;
  insert into public.publicacoes (user_id, midias) values (p_user, p_midias) returning id into v_id;
  update public.publicacao_arquivos set publicacao_id = v_id
    where caminho = any(p_arquivos) and user_id = p_user and publicacao_id is null and liberado_em is null;
  get diagnostics v_n = row_count;
  if v_n <> cardinality(p_arquivos) then
    raise exception 'Arquivo indisponível ou já usado em outra publicação.' using errcode = '23514';
  end if;
  insert into public.publicacao_destinos (publicacao_id, user_id, rede, conta_id, tipo, legenda, opcoes, agendado_para)
    select v_id, p_user, d ->> 'rede', d ->> 'conta_id', d ->> 'tipo', coalesce(d ->> 'legenda', ''), coalesce(d -> 'opcoes', '{}'::jsonb),
      coalesce((d ->> 'agendado_para')::timestamptz, now())
    from jsonb_array_elements(p_destinos) d;
  return v_id;
end $$;

-- 9) Fila justa: reveza entre clientes e contas -----------------------------
create or replace function public.publicacoes_reservar(p_user uuid default null, p_rede text default null, p_conta text default null, p_limite integer default 12)
returns setof public.publicacao_destinos
language plpgsql set search_path = '' as $$
declare v_reserva uuid := gen_random_uuid();
begin
  -- Mais de 1h de atraso: não publica sozinho, pede confirmação.
  update public.publicacao_destinos d
    set status = 'vencido', erro = 'Passou mais de 1 hora do horário marcado. Confirme se ainda quer publicar.', reserva = null, reservado_ate = null, proxima_em = null
    where d.status in ('agendado', 'pronto') and d.agendado_para < now() - interval '1 hour'
      and (d.reservado_ate is null or d.reservado_ate < now())
      and (p_user is null or d.user_id = p_user);

  return query
  with devidos as (
    select d.id, d.user_id, d.rede, d.conta_id, d.agendado_para, d.status
    from public.publicacao_destinos d
    where (d.status in ('preparando', 'processando', 'publicando')
        or (d.status = 'agendado' and d.agendado_para <= now() + interval '15 minutes')
        or (d.status = 'pronto' and d.agendado_para <= now()))
      and (d.proxima_em is null or d.proxima_em <= now())
      and (d.reservado_ate is null or d.reservado_ate < now())
      and (p_user is null or d.user_id = p_user) and (p_rede is null or d.rede = p_rede) and (p_conta is null or d.conta_id = p_conta)
  ), por_conta as (
    select v.*, row_number() over (partition by v.user_id, v.rede, v.conta_id order by (v.status = 'pronto') desc, v.agendado_para, v.id) as vez_conta from devidos v
  ), ordem as (
    select c.*, row_number() over (partition by c.user_id order by c.vez_conta, (c.status = 'pronto') desc, c.agendado_para, c.id) as vez_cliente from por_conta c
  ), escolhidos as (
    select d.id from public.publicacao_destinos d join ordem o on o.id = d.id
    where (d.reservado_ate is null or d.reservado_ate < now()) and d.status = o.status
    order by o.vez_cliente, (o.status = 'pronto') desc, o.agendado_para
    limit greatest(1, least(p_limite, 50))
    for update of d skip locked
  )
  update public.publicacao_destinos d set reserva = v_reserva, reservado_ate = now() + interval '4 minutes'
    from escolhidos e where d.id = e.id returning d.*;
end $$;

-- 10) Exclusão de arquivos --------------------------------------------------
-- Entrega os que já podem ser apagados. A linha só some depois que o arquivo for excluído; se falhar, tenta de novo.
create or replace function public.publicacao_arquivos_para_excluir(p_limite integer default 100) returns setof text
language plpgsql set search_path = '' as $$
begin
  -- Falhou ou venceu e ninguém mexeu em 7 dias: não segura mais os arquivos.
  update public.publicacoes p set arquivos_liberados_em = now()
    where p.arquivos_liberados_em is null
      and exists (select 1 from public.publicacao_destinos d where d.publicacao_id = p.id)
      and not exists (select 1 from public.publicacao_destinos d where d.publicacao_id = p.id and d.recebido_em is null
        and not (d.status in ('erro', 'vencido') and d.atualizado_em < now() - interval '7 days'));
  update public.publicacao_arquivos a set liberado_em = now(), proxima_em = now()
    from public.publicacoes p where p.id = a.publicacao_id and p.arquivos_liberados_em is not null and a.liberado_em is null;

  return query
  with alvo as (
    select a.caminho from public.publicacao_arquivos a
    where a.proxima_em <= now()
      -- Enviado e nunca usado em uma publicação.
      and (a.liberado_em is not null or (a.publicacao_id is null and a.criado_em < now() - interval '24 hours'))
    order by a.proxima_em limit greatest(1, least(p_limite, 500)) for update skip locked
  )
  update public.publicacao_arquivos a
    set liberado_em = coalesce(a.liberado_em, now()), tentativas = a.tentativas + 1,
      proxima_em = now() + make_interval(mins => least(1440, (2 ^ least(a.tentativas, 10))::integer))
    from alvo where a.caminho = alvo.caminho returning a.caminho;
end $$;

-- 11) Acesso: somente o servidor --------------------------------------------
do $$
declare t text; f regprocedure;
begin
  foreach t in array array['redes_contas', 'publicacoes', 'publicacao_destinos', 'publicacao_arquivos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('redes_contas_sincronizar', 'publicacao_destinos_conferir', 'publicacao_destinos_liberar', 'publicacoes_antes_excluir',
      'publicacao_criar', 'publicacoes_reservar', 'publicacao_arquivos_para_excluir') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
