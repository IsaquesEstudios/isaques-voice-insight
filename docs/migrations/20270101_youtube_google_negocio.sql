-- Executar no banco EXTERNO da aplicação, depois de 20261223_publicacoes_redes.sql.
-- YouTube e Google Meu Negócio: conexões próprias (separadas da Agenda) e publicação pela mesma fila.
-- Só acrescenta: nada do Instagram, Facebook ou Agenda muda. Pode ser executado mais de uma vez.

-- 1) Redes e formatos aceitos ------------------------------------------------
alter table public.redes_contas drop constraint if exists redes_contas_rede;
alter table public.redes_contas add constraint redes_contas_rede
  check (rede in ('instagram', 'facebook', 'tiktok', 'youtube', 'google_negocio'));

alter table public.publicacao_destinos drop constraint if exists publicacao_destinos_formato;
alter table public.publicacao_destinos add constraint publicacao_destinos_formato check (
  (rede = 'instagram' and tipo in ('FOTO', 'CARROSSEL', 'REELS', 'STORY'))
  or (rede = 'facebook' and tipo in ('TEXTO', 'FOTO', 'CARROSSEL', 'VIDEO', 'REELS', 'STORY'))
  or (rede = 'tiktok' and tipo in ('VIDEO', 'FOTO', 'CARROSSEL'))
  or (rede = 'youtube' and tipo = 'VIDEO')
  or (rede = 'google_negocio' and tipo in ('NOVIDADE', 'OFERTA', 'EVENTO')));

-- Nas redes do Google, o arquivo só é considerado recebido quando a publicação termina.
alter table public.publicacao_destinos drop constraint if exists publicacao_destinos_pronto;
alter table public.publicacao_destinos add constraint publicacao_destinos_pronto check (
  status not in ('pronto', 'publicando')
  or (rede in ('youtube', 'google_negocio') and status = 'publicando')
  or (container_id is not null and recebido_em is not null));

-- 2) Conexões ----------------------------------------------------------------
create table if not exists public.google_redes_conexoes (
  user_id uuid not null references auth.users(id) on delete cascade,
  servico text not null,
  email text,
  access_ciphertext text not null,
  refresh_ciphertext text not null,
  expires_at timestamptz not null,
  -- Canal do YouTube ou empresa do Google Meu Negócio; vazio enquanto a empresa não foi escolhida.
  conta_id text,
  conta_nome text not null default '',
  conta_dados jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, servico),
  constraint google_redes_servico check (servico in ('youtube', 'google_negocio')),
  constraint google_redes_conta check (conta_id is null or length(conta_id) between 1 and 200)
);
create index if not exists google_redes_email on public.google_redes_conexoes (email);

-- 3) Contas espelhadas, com as mesmas regras das outras redes ----------------
create or replace function public.google_redes_espelhar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.conta_id is not null
      and (tg_op = 'DELETE' or new.conta_id is distinct from old.conta_id) then
    update public.redes_contas set ativa = false, atualizada_em = now()
      where user_id = old.user_id and rede = old.servico and conta_id = old.conta_id;
    update public.publicacao_destinos
      set status = 'erro', erro = 'A conta foi desconectada. Conecte novamente e tente de novo.', reserva = null, reservado_ate = null
      where user_id = old.user_id and rede = old.servico and conta_id = old.conta_id
        and status in ('agendado', 'preparando', 'processando', 'pronto');
  end if;
  if tg_op <> 'DELETE' and new.conta_id is not null then
    insert into public.redes_contas (user_id, rede, conta_id, nome)
      values (new.user_id, new.servico, new.conta_id, new.conta_nome)
      on conflict (user_id, rede, conta_id) do update set nome = excluded.nome, ativa = true, atualizada_em = now();
  end if;
  return null;
end $$;
drop trigger if exists google_redes_espelhar on public.google_redes_conexoes;
create trigger google_redes_espelhar after insert or update or delete on public.google_redes_conexoes
  for each row execute function public.google_redes_espelhar();

-- 4) Acesso: somente o servidor ----------------------------------------------
alter table public.google_redes_conexoes enable row level security;
revoke all on public.google_redes_conexoes from public, anon, authenticated;
grant all on public.google_redes_conexoes to service_role;
revoke all on function public.google_redes_espelhar() from public, anon, authenticated;
grant execute on function public.google_redes_espelhar() to service_role;

notify pgrst, 'reload schema';
