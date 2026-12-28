-- Executar no banco EXTERNO da aplicação. Pode ser executado mais de uma vez. Só acrescenta.
-- Voz do agente de IA nas ligações: { voz_id, velocidade, jeito }. Vazia = voz padrão.
alter table public.whatsapp_ai_agents add column if not exists voz jsonb;

-- Redirecionamento: o atendente entra na mesma sala e vira uma segunda linha em voz_chamadas (origem 'redirecionamento').
create index if not exists voz_chamadas_redirecionadas on public.voz_chamadas (user_id) where origem = 'redirecionamento' and status = 'aberta';

-- Reserva os próximos contatos. A lista espera quando não há quem receba o próximo redirecionamento.
create or replace function public.voz_campanha_tomar(p_campanha uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare c public.voz_campanhas; vagas int; livres int; numeros text[]; ocupados text[]; r jsonb;
begin
  select * into c from public.voz_campanhas where id = p_campanha and status = 'ativa' for update;
  if c.id is null then return '[]'; end if;

  -- Campanhas antigas têm um número só, em 'transferencia'.
  select array_agg(distinct regexp_replace(n, '\D', '', 'g')) into numeros from (
    select jsonb_array_elements_text(case when jsonb_typeof(c.proposito->'transferencias') = 'array' and c.proposito->'transferencias' <> '[]' then c.proposito->'transferencias'
      else jsonb_build_array(coalesce(c.proposito->>'transferencia', '')) end) n) x where n ~ '\d';
  if numeros is not null then
    -- O mesmo atendente pode estar em outra campanha ou ligação da conta.
    select coalesce(array_agg(distinct numero), '{}') into ocupados from public.voz_chamadas
     where user_id = c.user_id and origem = 'redirecionamento' and status = 'aberta';
    if numeros <@ ocupados then return '[]'; end if;
    if c.proposito->>'enquanto_atende' = 'pausar' and exists (
      select 1 from public.voz_chamadas h join public.voz_chamadas o on o.sala = h.sala and o.campanha_id = c.id
       where h.origem = 'redirecionamento' and h.status = 'aberta') then return '[]'; end if;
  end if;

  -- Quem já está com um atendente não ocupa mais a IA.
  vagas := c.simultaneas - (select count(*) from public.voz_campanha_contatos t left join public.voz_chamadas v on v.id = t.chamada_id
    where t.campanha_id = c.id and t.status = 'chamando'
      and not exists (select 1 from public.voz_chamadas h where h.sala = v.sala and h.origem = 'redirecionamento' and h.status = 'aberta'));
  -- A conta tem no máximo 2 ligações ao mesmo tempo; reservado sem discar também conta.
  livres := 2 - (select count(distinct sala) from public.voz_chamadas where user_id = c.user_id and status = 'aberta')
    - (select count(*) from public.voz_campanha_contatos where campanha_id = c.id and status = 'chamando' and chamada_id is null);
  vagas := least(vagas, livres);
  if vagas <= 0 then return '[]'; end if;
  with t as (
    update public.voz_campanha_contatos set status = 'chamando', tentativas = tentativas + 1, tomado_em = now(), chamada_id = null
     where id in (select id from public.voz_campanha_contatos where campanha_id = c.id and status = 'pendente' and proxima_em <= now()
                   order by tentativas, ordem limit vagas)
    returning id, nome, telefone, campos, tentativas)
  select coalesce(jsonb_agg(to_jsonb(t)), '[]') into r from t;
  return r;
end $$;

create or replace function public.voz_campanhas_listar(p_user uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'criada_em' desc), '[]') from (
    select jsonb_build_object('id', c.id, 'nome', c.nome, 'status', c.status, 'motivo', c.motivo, 'criada_em', c.criada_em, 'dias', c.dias,
      'hora_inicio', c.hora_inicio, 'hora_fim', c.hora_fim, 'total', count(t.id),
      'na_fila', count(t.id) filter (where t.status in ('pendente', 'chamando')),
      'cumpridos', count(t.id) filter (where t.status = 'concluido' and v.resultado = 'cumprido'),
      'custo', coalesce((select sum(l.custo) from public.voz_chamadas l where l.campanha_id = c.id), 0),
      'atendendo', (select count(*) from public.voz_chamadas l where l.campanha_id = c.id and l.origem = 'redirecionamento' and l.status = 'aberta')) x
    from public.voz_campanhas c left join public.voz_campanha_contatos t on t.campanha_id = c.id left join public.voz_chamadas v on v.id = t.chamada_id
    where c.user_id = p_user group by c.id order by c.criada_em desc limit 100) s
$$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'voz\_campanha%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
