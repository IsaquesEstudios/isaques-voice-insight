-- Executar no banco EXTERNO da aplicação. Pode ser executado mais de uma vez.
-- Plano de voz: saldo pré-pago, extrato, uso das ligações e pedidos de número.
-- Só acrescenta: nada existente é alterado ou apagado. Só o servidor acessa.
-- Dinheiro em milionésimos de real (R$ 1,00 = 1.000.000), sempre inteiro.

create table if not exists public.voz_carteiras (
  user_id uuid primary key references auth.users(id) on delete cascade,
  saldo bigint not null default 0 check (saldo >= 0),
  reservado bigint not null default 0 check (reservado >= 0),
  limite_diario bigint not null default 50000000 check (limite_diario >= 0),
  isento boolean not null default false,
  criado_em timestamptz not null default now(),
  check (reservado <= saldo)
);

-- "referencia" é única: o mesmo pagamento ou a mesma ligação nunca entra duas vezes.
create table if not exists public.voz_lancamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('recarga', 'ligacao', 'numero', 'estorno', 'ajuste')),
  valor bigint not null,
  saldo_apos bigint not null,
  referencia text not null unique,
  descricao text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists voz_lancamentos_conta on public.voz_lancamentos (user_id, criado_em desc);

create table if not exists public.voz_chamadas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sala text not null,
  identidade text not null default '',
  direcao text not null check (direcao in ('saida', 'entrada')),
  numero text not null default '',
  origem text not null default '',
  preco_minuto bigint not null check (preco_minuto >= 0),
  reservado bigint not null default 0,
  status text not null default 'aberta' check (status in ('aberta', 'encerrada', 'nao_atendida')),
  criada_em timestamptz not null default now(),
  visto_em timestamptz not null default now(),
  atendida_em timestamptz,
  encerrada_em timestamptz,
  segundos integer not null default 0,
  custo bigint not null default 0,
  unique (sala, identidade)
);
create index if not exists voz_chamadas_conta on public.voz_chamadas (user_id, encerrada_em desc);
create index if not exists voz_chamadas_abertas on public.voz_chamadas (user_id) where status = 'aberta';

create table if not exists public.voz_numeros (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('fixo', 'celular')),
  ddd text not null,
  status text not null default 'em_analise' check (status in ('em_analise', 'correcao', 'ativo', 'suspenso', 'recusado', 'cancelado')),
  numero text,
  mensal bigint not null check (mensal > 0),
  dados_cifrados text,
  termos_em timestamptz not null default now(),
  pago_ate timestamptz,
  motivo text,
  -- Número escolhido na tela e o andamento da compra na operadora.
  escolhido text,
  requisitos_id text,
  requisitos_em timestamptz,
  pedido_id text,
  operadora_id text,
  conferido_em timestamptz,
  falha text,
  cancelar boolean not null default false,
  liberado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists voz_numeros_conta on public.voz_numeros (user_id, criado_em desc);
create unique index if not exists voz_numeros_numero on public.voz_numeros (numero) where numero is not null and status in ('ativo', 'suspenso');

create table if not exists public.voz_documentos (
  id uuid primary key default gen_random_uuid(),
  numero_id uuid not null references public.voz_numeros(id) on delete cascade,
  tipo text not null,
  mime text not null,
  conteudo_cifrado text not null
);
create index if not exists voz_documentos_numero on public.voz_documentos (numero_id);

-- Ligação única entre a operadora e o LiveKit (uma linha só), com saldo e DDDs em estoque.
create table if not exists public.voz_operadora (
  id integer primary key default 1 check (id = 1),
  conexao_id text,
  acesso_cifrado text,
  montando_em timestamptz,
  saldo numeric,
  saldo_em timestamptz,
  ddds jsonb not null default '[]',
  ddds_em timestamptz
);
insert into public.voz_operadora (id) values (1) on conflict do nothing;

-- Cobrança por minuto iniciado.
create or replace function public.voz_custo(p_segundos numeric, p_preco bigint)
returns bigint language sql immutable set search_path = '' as $$
  select (ceil(greatest(p_segundos, 0) / 60.0) * p_preco)::bigint
$$;

create or replace function public.voz_inicio(p_unidade text)
returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc(p_unidade, now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
$$;

-- Trava e devolve a carteira, criando na primeira vez.
create or replace function public.voz_travar(p_user uuid)
returns public.voz_carteiras language plpgsql set search_path = '' as $$
declare c public.voz_carteiras;
begin
  insert into public.voz_carteiras (user_id) values (p_user) on conflict do nothing;
  select * into c from public.voz_carteiras where user_id = p_user for update;
  return c;
end $$;

-- Quanto ainda pode ser gasto em ligações agora: o menor entre o saldo livre e o que resta do limite do dia.
create or replace function public.voz_disponivel(p_user uuid)
returns bigint language sql stable set search_path = '' as $$
  select greatest(0, least(c.saldo - c.reservado, c.limite_diario - c.reservado - coalesce(
    (select sum(custo) from public.voz_chamadas where user_id = p_user and encerrada_em >= public.voz_inicio('day')), 0)))::bigint
  from public.voz_carteiras c where c.user_id = p_user
$$;

-- Entrada (valor positivo) ou saída (negativo). Repetir a referência não muda nada. False = saldo insuficiente.
create or replace function public.voz_lancar(p_user uuid, p_tipo text, p_valor bigint, p_referencia text, p_descricao text)
returns boolean language plpgsql set search_path = '' as $$
declare c public.voz_carteiras;
begin
  c := public.voz_travar(p_user);
  if exists (select 1 from public.voz_lancamentos where referencia = p_referencia) then return true; end if;
  if p_valor < 0 and c.saldo - c.reservado + p_valor < 0 then return false; end if;
  update public.voz_carteiras set saldo = saldo + p_valor where user_id = p_user;
  insert into public.voz_lancamentos (user_id, tipo, valor, saldo_apos, referencia, descricao)
  values (p_user, p_tipo, p_valor, c.saldo + p_valor, p_referencia, p_descricao);
  return true;
end $$;

-- Pix devolvido: tira do saldo o que ainda houver, sem negativar.
create or replace function public.voz_devolver_recarga(p_user uuid, p_valor bigint, p_referencia text)
returns boolean language plpgsql set search_path = '' as $$
declare c public.voz_carteiras;
begin
  c := public.voz_travar(p_user);
  return public.voz_lancar(p_user, 'estorno', -least(p_valor, c.saldo - c.reservado), p_referencia, 'Pix devolvido');
end $$;

-- Abre a ligação e reserva o primeiro minuto. Se ela já foi registrada pelo painel, completa o registro existente.
create or replace function public.voz_iniciar(p_user uuid, p_sala text, p_identidade text, p_direcao text, p_numero text,
  p_origem text, p_preco bigint, p_limite integer default null)
returns jsonb language plpgsql set search_path = '' as $$
declare c public.voz_carteiras; v public.voz_chamadas; livre bigint;
begin
  c := public.voz_travar(p_user);
  select * into v from public.voz_chamadas where sala = p_sala and identidade = p_identidade;
  if v.id is null and p_identidade <> '' then
    select * into v from public.voz_chamadas
     where user_id = p_user and status = 'aberta' and identidade = '' and direcao = p_direcao
       and (sala = p_sala or (sala like 'pendente:%' and numero = p_numero and p_numero <> ''))
     order by (sala = p_sala) desc, criada_em limit 1;
    if v.id is not null then
      update public.voz_chamadas set sala = p_sala, identidade = p_identidade, visto_em = now() where id = v.id returning * into v;
    end if;
  end if;
  if v.id is not null then
    if v.user_id <> p_user then return jsonb_build_object('ok', false, 'motivo', 'conta'); end if;
    return jsonb_build_object('ok', v.status = 'aberta', 'motivo', 'encerrada', 'id', v.id);
  end if;
  if p_limite is not null and (select count(distinct sala) from public.voz_chamadas where user_id = p_user and status = 'aberta') >= p_limite then
    return jsonb_build_object('ok', false, 'motivo', 'simultaneas');
  end if;
  livre := public.voz_disponivel(p_user);
  if p_preco > livre then
    return jsonb_build_object('ok', false, 'motivo', case when c.saldo - c.reservado < p_preco then 'saldo' else 'limite_diario' end);
  end if;
  insert into public.voz_chamadas (user_id, sala, identidade, direcao, numero, origem, preco_minuto, reservado)
  values (p_user, p_sala, p_identidade, p_direcao, p_numero, p_origem, p_preco, p_preco) returning * into v;
  update public.voz_carteiras set reservado = reservado + p_preco where user_id = p_user;
  return jsonb_build_object('ok', true, 'id', v.id,
    'minutos', case when p_preco = 0 then null else livre / p_preco end);
end $$;

-- Garante dinheiro reservado até p_segundos de conversa. False = acabou o saldo ou o limite do dia.
create or replace function public.voz_reservar(p_id uuid, p_segundos numeric)
returns boolean language plpgsql set search_path = '' as $$
declare v public.voz_chamadas; falta bigint;
begin
  select * into v from public.voz_chamadas where id = p_id;
  if v.id is null then return false; end if;
  perform public.voz_travar(v.user_id);
  select * into v from public.voz_chamadas where id = p_id for update;
  if v.status <> 'aberta' then return false; end if;
  update public.voz_chamadas set visto_em = now() where id = p_id;
  falta := public.voz_custo(p_segundos, v.preco_minuto) - v.reservado;
  if falta <= 0 then return true; end if;
  if falta > public.voz_disponivel(v.user_id) then return false; end if;
  update public.voz_chamadas set reservado = reservado + falta where id = p_id;
  update public.voz_carteiras set reservado = reservado + falta where user_id = v.user_id;
  return true;
end $$;

-- Fecha a ligação uma única vez: libera a reserva e cobra só o que foi falado. Sem atendimento, não cobra.
create or replace function public.voz_encerrar(p_id uuid, p_fim timestamptz default now())
returns bigint language plpgsql set search_path = '' as $$
declare v public.voz_chamadas; c public.voz_carteiras; seg integer := 0; total bigint := 0;
begin
  select * into v from public.voz_chamadas where id = p_id;
  if v.id is null then return 0; end if;
  c := public.voz_travar(v.user_id);
  select * into v from public.voz_chamadas where id = p_id for update;
  if v.status <> 'aberta' then return v.custo; end if;
  if v.atendida_em is not null then
    seg := greatest(1, ceil(extract(epoch from least(p_fim, now()) - v.atendida_em)))::integer;
    total := least(public.voz_custo(seg, v.preco_minuto), c.saldo - c.reservado + v.reservado);
  end if;
  update public.voz_carteiras set reservado = reservado - v.reservado where user_id = v.user_id;
  update public.voz_chamadas set status = case when v.atendida_em is null then 'nao_atendida' else 'encerrada' end,
    encerrada_em = now(), segundos = seg, custo = total, reservado = 0 where id = p_id;
  if total > 0 then
    perform public.voz_lancar(v.user_id, 'ligacao', -total, 'ligacao:' || p_id,
      case v.direcao when 'entrada' then 'Ligação recebida' else 'Ligação feita' end
      || case when v.numero <> '' then ' · ' || v.numero else '' end || ' · ' || ceil(seg / 60.0) || ' min');
  end if;
  return total;
end $$;

-- Situação da conta para a tela e para decidir a tarifa.
create or replace function public.voz_resumo(p_user uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare c public.voz_carteiras;
begin
  c := public.voz_travar(p_user);
  return jsonb_build_object('saldo', c.saldo, 'reservado', c.reservado, 'limite_diario', c.limite_diario, 'isento', c.isento,
    'gasto_hoje', coalesce((select sum(custo) from public.voz_chamadas where user_id = p_user and encerrada_em >= public.voz_inicio('day')), 0),
    'segundos_mes', coalesce((select sum(case when status = 'aberta' then ceil(extract(epoch from now() - atendida_em)) else segundos end)
      from public.voz_chamadas where user_id = p_user and atendida_em >= public.voz_inicio('month')), 0));
end $$;

-- Pedido de número: grava e cobra o primeiro mês juntos. Repetir o mesmo pedido não cobra de novo.
create or replace function public.voz_pedir_numero(p_id uuid, p_user uuid, p_tipo text, p_ddd text, p_mensal bigint, p_dados text, p_documentos jsonb, p_escolhido text default null)
returns text language plpgsql set search_path = '' as $$
declare c public.voz_carteiras; dono uuid;
begin
  c := public.voz_travar(p_user);
  select user_id into dono from public.voz_numeros where id = p_id;
  if dono is not null then return case when dono = p_user then 'ok' else 'invalido' end; end if;
  if c.saldo - c.reservado < p_mensal then return 'saldo'; end if;
  insert into public.voz_numeros (id, user_id, tipo, ddd, mensal, dados_cifrados, escolhido) values (p_id, p_user, p_tipo, p_ddd, p_mensal, p_dados, p_escolhido);
  insert into public.voz_documentos (numero_id, tipo, mime, conteudo_cifrado)
  select p_id, d ->> 'tipo', d ->> 'mime', d ->> 'conteudo' from jsonb_array_elements(p_documentos) d;
  perform public.voz_lancar(p_user, 'numero', -p_mensal, 'numero:' || p_id || ':inicio', 'Número com DDD ' || p_ddd || ' · primeiro mês');
  return 'ok';
end $$;

-- Resultado da análise. Recusado: o valor volta para o saldo. Nos dois casos os documentos são apagados.
create or replace function public.voz_resolver_numero(p_id uuid, p_numero text default null, p_motivo text default null)
returns text language plpgsql set search_path = '' as $$
declare n public.voz_numeros;
begin
  select * into n from public.voz_numeros where id = p_id;
  if n.id is null then return 'nao_encontrado'; end if;
  perform public.voz_travar(n.user_id);
  select * into n from public.voz_numeros where id = p_id for update;
  if n.status not in ('em_analise', 'correcao') then return n.status; end if;
  if p_numero is not null then
    if p_numero !~ '^\+55[1-9][0-9]{9,10}$' then return 'numero_invalido'; end if;
    update public.voz_numeros set status = 'ativo', numero = p_numero, motivo = null, falha = null, pago_ate = now() + interval '1 month' where id = p_id;
  else
    update public.voz_numeros set status = 'recusado', motivo = coalesce(p_motivo, 'Documentos recusados pela operadora.') where id = p_id;
    perform public.voz_lancar(n.user_id, 'estorno', n.mensal, 'numero:' || p_id || ':estorno', 'Pedido de número recusado · valor devolvido');
  end if;
  delete from public.voz_documentos where numero_id = p_id;
  return case when p_numero is not null then 'ativo' else 'recusado' end;
end $$;

-- Documento recusado: a pessoa manda de novo e o mesmo pedido segue, sem outra cobrança.
create or replace function public.voz_corrigir_numero(p_id uuid, p_user uuid, p_dados text, p_documentos jsonb)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.voz_numeros set status = 'em_analise', motivo = null, falha = null, dados_cifrados = p_dados, requisitos_id = null, requisitos_em = null, conferido_em = null
   where id = p_id and user_id = p_user and status = 'correcao';
  if not found then return false; end if;
  delete from public.voz_documentos where numero_id = p_id;
  insert into public.voz_documentos (numero_id, tipo, mime, conteudo_cifrado)
  select p_id, d ->> 'tipo', d ->> 'mime', d ->> 'conteudo' from jsonb_array_elements(p_documentos) d;
  return true;
end $$;

-- Pega pedidos em andamento e números a devolver. Quem pegou fica com ele por 5 minutos (30 depois de uma falha): duas rotinas nunca compram o mesmo.
create or replace function public.voz_tomar_numeros(p_id uuid default null)
returns setof public.voz_numeros language sql set search_path = '' as $$
  update public.voz_numeros set conferido_em = now() where id in (
    select id from public.voz_numeros
     where (status in ('em_analise', 'correcao') or (status = 'cancelado' and operadora_id is not null and liberado_em is null))
       and (p_id is null or id = p_id) and (conferido_em is null or conferido_em < now() - case when falha is null then interval '5 minutes' else interval '30 minutes' end)
     order by conferido_em nulls first, criado_em limit 5 for update skip locked)
  returning *
$$;

-- Só uma rotina monta a conexão com a operadora.
create or replace function public.voz_montar_conexao()
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.voz_operadora set montando_em = now()
   where id = 1 and conexao_id is null and (montando_em is null or montando_em < now() - interval '5 minutes');
  return found;
end $$;

-- Mensalidade dos números: 7 dias de tolerância, depois suspende; 30 dias após o vencimento, cancela.
create or replace function public.voz_renovar_numeros()
returns integer language plpgsql set search_path = '' as $$
declare n record; feitos integer := 0;
begin
  for n in select * from public.voz_numeros where status in ('ativo', 'suspenso') and pago_ate <= now() order by pago_ate limit 200 for update skip locked loop
    if n.cancelar then
      update public.voz_numeros set status = 'cancelado', motivo = 'Cancelado a pedido.', conferido_em = null where id = n.id;
    elsif n.pago_ate < now() - interval '30 days' then
      update public.voz_numeros set status = 'cancelado', motivo = 'Mensalidade em aberto por mais de 30 dias.', conferido_em = null where id = n.id;
    elsif public.voz_lancar(n.user_id, 'numero', -n.mensal, 'numero:' || n.id || ':' || extract(epoch from n.pago_ate), 'Mensalidade do número ' || n.numero) then
      update public.voz_numeros set status = 'ativo', pago_ate = n.pago_ate + interval '1 month' where id = n.id;
      feitos := feitos + 1;
    elsif n.pago_ate < now() - interval '7 days' and n.status = 'ativo' then
      update public.voz_numeros set status = 'suspenso' where id = n.id;
    end if;
  end loop;
  return feitos;
end $$;

do $$
declare t text; f regprocedure;
begin
  foreach t in array array['voz_carteiras', 'voz_lancamentos', 'voz_chamadas', 'voz_numeros', 'voz_documentos', 'voz_operadora'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('voz_custo', 'voz_inicio', 'voz_travar', 'voz_disponivel', 'voz_lancar', 'voz_devolver_recarga',
      'voz_iniciar', 'voz_reservar', 'voz_encerrar', 'voz_resumo', 'voz_pedir_numero', 'voz_resolver_numero', 'voz_renovar_numeros',
      'voz_corrigir_numero', 'voz_tomar_numeros', 'voz_montar_conexao')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
