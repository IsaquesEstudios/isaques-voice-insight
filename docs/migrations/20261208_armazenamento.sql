-- Armazenamento por conta (banco externo): medição do uso e limpeza automática.
-- A limpeza remove dados somente do painel; nada é apagado no WhatsApp ou no Instagram.

create table if not exists public.armazenamento_config (
  user_id uuid primary key,
  modo text not null default 'midias' check (modo in ('midias', 'textos', 'tudo')),
  updated_at timestamptz not null default now()
);
grant all on public.armazenamento_config to service_role;
alter table public.armazenamento_config enable row level security;

-- Controle para a limpeza rodar no máximo uma vez por dia.
create table if not exists public.armazenamento_execucoes (
  id integer primary key default 1 check (id = 1),
  ultima_em timestamptz
);
grant all on public.armazenamento_execucoes to service_role;
alter table public.armazenamento_execucoes enable row level security;

alter table public.whatsapp_mensagens add column if not exists media_cache text;
create index if not exists whatsapp_mensagens_user_criado_idx on public.whatsapp_mensagens (user_id, criado_em);

create or replace function public.armazenamento_uso(p_user_id uuid)
returns table (texto_bytes bigint, midia_bytes bigint)
language sql
stable
set search_path = public
as $$
  select
    coalesce(sum(octet_length(coalesce(texto, ''))), 0)::bigint,
    coalesce(sum(octet_length(coalesce(media_cache, ''))), 0)::bigint
  from public.whatsapp_mensagens
  where user_id = p_user_id
$$;
revoke execute on function public.armazenamento_uso(uuid) from public, anon, authenticated;
grant execute on function public.armazenamento_uso(uuid) to service_role;

create or replace function public.armazenamento_limpar(p_dias integer, p_modo_padrao text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_ultima timestamptz;
  v_corte timestamptz := now() - make_interval(days => greatest(p_dias, 30));
  v_midias integer := 0;
  v_textos integer := 0;
  v_tudo integer := 0;
begin
  insert into public.armazenamento_execucoes (id, ultima_em) values (1, null) on conflict (id) do nothing;
  select ultima_em into v_ultima from public.armazenamento_execucoes where id = 1 for update;
  if v_ultima is not null and v_ultima > now() - interval '20 hours' then
    return jsonb_build_object('executado', false);
  end if;
  update public.armazenamento_execucoes set ultima_em = now() where id = 1;

  -- Opção 1: apenas imagens e demais arquivos guardados.
  update public.whatsapp_mensagens m
     set media_cache = null
   where m.criado_em < v_corte
     and m.media_cache is not null
     and coalesce((select c.modo from public.armazenamento_config c where c.user_id = m.user_id), p_modo_padrao) = 'midias';
  get diagnostics v_midias = row_count;

  -- Opção 2: apenas mensagens de texto.
  delete from public.whatsapp_mensagens m
   where m.criado_em < v_corte
     and m.media_id is null
     and m.media_cache is null
     and coalesce((select c.modo from public.armazenamento_config c where c.user_id = m.user_id), p_modo_padrao) = 'textos';
  get diagnostics v_textos = row_count;

  -- Opção 3: textos e imagens.
  delete from public.whatsapp_mensagens m
   where m.criado_em < v_corte
     and coalesce((select c.modo from public.armazenamento_config c where c.user_id = m.user_id), p_modo_padrao) = 'tudo';
  get diagnostics v_tudo = row_count;

  return jsonb_build_object('executado', true, 'midias', v_midias, 'textos', v_textos, 'tudo', v_tudo);
end;
$$;
revoke execute on function public.armazenamento_limpar(integer, text) from public, anon, authenticated;
grant execute on function public.armazenamento_limpar(integer, text) to service_role;
