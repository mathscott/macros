create table if not exists public.alimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  marca text not null default '',
  calorias numeric not null default 0,
  carboidratos numeric not null default 0,
  proteina numeric not null default 0,
  gordura numeric not null default 0,
  preco_kg numeric not null default 0
);

create table if not exists public.dias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data date not null,
  meta_calorias numeric not null default 1900,
  meta_carboidratos numeric not null default 238,
  meta_proteina numeric not null default 95,
  meta_gordura numeric not null default 63,
  unique (user_id, data),
  unique (id, user_id)
);

create table if not exists public.refeicoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia_id uuid not null,
  nome text not null,
  ordem integer not null default 0,
  unique (id, user_id),
  foreign key (dia_id, user_id)
    references public.dias (id, user_id) on delete cascade
);

create table if not exists public.consumo (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  refeicao_id uuid not null,
  alimento_id uuid,
  nome text not null,
  marca text not null default '',
  quantidade numeric not null default 0,
  calorias_100g numeric not null default 0,
  carboidratos_100g numeric not null default 0,
  proteina_100g numeric not null default 0,
  gordura_100g numeric not null default 0,
  preco_kg numeric not null default 0,
  foreign key (refeicao_id, user_id)
    references public.refeicoes (id, user_id) on delete cascade
);

create index if not exists refeicoes_dia_id_idx on public.refeicoes (dia_id);
create index if not exists consumo_refeicao_id_idx on public.consumo (refeicao_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.alimentos, public.dias, public.refeicoes, public.consumo
  to authenticated;

alter table public.alimentos enable row level security;
alter table public.dias enable row level security;
alter table public.refeicoes enable row level security;
alter table public.consumo enable row level security;

drop policy if exists "Users manage their own foods" on public.alimentos;
create policy "Users manage their own foods" on public.alimentos
  for all using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their own days" on public.dias;
create policy "Users manage their own days" on public.dias
  for all using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their own meals" on public.refeicoes;
create policy "Users manage their own meals" on public.refeicoes
  for all using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their own consumption" on public.consumo;
create policy "Users manage their own consumption" on public.consumo
  for all using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
