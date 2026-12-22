create table if not exists public.alimentos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  marca text not null default '',
  calorias numeric not null default 0,
  carboidratos numeric not null default 0,
  proteina numeric not null default 0,
  gordura numeric not null default 0,
  preco_kg numeric not null default 0,
  unidades jsonb not null default '[]'::jsonb
);

create table if not exists public.dias (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  meta_calorias numeric not null default 1900,
  meta_carboidratos numeric not null default 238,
  meta_proteina numeric not null default 95,
  meta_gordura numeric not null default 63
);

create table if not exists public.refeicoes (
  id uuid primary key default gen_random_uuid(),
  dia_id uuid not null references public.dias(id) on delete cascade,
  nome text not null,
  ordem integer not null default 0
);

create table if not exists public.consumo (
  id uuid primary key default gen_random_uuid(),
  refeicao_id uuid not null references public.refeicoes(id) on delete cascade,
  alimento_id uuid,
  receita_id uuid,
  nome text not null,
  marca text not null default '',
  quantidade numeric not null default 0,
  calorias_100g numeric not null default 0,
  carboidratos_100g numeric not null default 0,
  proteina_100g numeric not null default 0,
  gordura_100g numeric not null default 0,
  preco_kg numeric not null default 0,
  ordem_na_refeicao integer not null default 0,
  unidade text not null default '',
  unidade_g numeric not null default 0
);

create table if not exists public.receitas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  peso_final numeric not null default 0,
  porcoes numeric not null default 1,
  descricao text not null default '',
  unidades jsonb not null default '[]'::jsonb
);

create table if not exists public.receita_ingredientes (
  id uuid primary key default gen_random_uuid(),
  receita_id uuid not null references public.receitas(id) on delete cascade,
  alimento_id uuid,
  nome text not null,
  marca text not null default '',
  quantidade numeric not null default 0,
  calorias_100g numeric not null default 0,
  carboidratos_100g numeric not null default 0,
  proteina_100g numeric not null default 0,
  gordura_100g numeric not null default 0,
  preco_kg numeric not null default 0
);

create table if not exists public.app_config (
  id text primary key check (id = 'global'),
  refeicoes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.consumo
  add column if not exists receita_id uuid;

alter table public.consumo
  add column if not exists ordem_na_refeicao integer not null default 0;

alter table public.alimentos
  add column if not exists unidades jsonb not null default '[]'::jsonb;

alter table public.consumo
  add column if not exists unidade text not null default '';

alter table public.consumo
  add column if not exists unidade_g numeric not null default 0;

alter table public.receitas
  add column if not exists unidades jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'consumo_receita_id_fkey'
      and conrelid = 'public.consumo'::regclass
  ) then
    alter table public.consumo
      add constraint consumo_receita_id_fkey
      foreign key (receita_id) references public.receitas(id) on delete set null;
  end if;
end
$$;

-- Remove ownership constraints from the earlier per-account schema, if present.
alter table public.alimentos drop column if exists user_id cascade;
alter table public.dias drop column if exists user_id cascade;
alter table public.refeicoes drop column if exists user_id cascade;
alter table public.consumo drop column if exists user_id cascade;
alter table public.receitas drop column if exists user_id cascade;
alter table public.receita_ingredientes drop column if exists user_id cascade;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'refeicoes_dia_id_fkey'
      and conrelid = 'public.refeicoes'::regclass
  ) then
    alter table public.refeicoes
      add constraint refeicoes_dia_id_fkey
      foreign key (dia_id) references public.dias(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'consumo_refeicao_id_fkey'
      and conrelid = 'public.consumo'::regclass
  ) then
    alter table public.consumo
      add constraint consumo_refeicao_id_fkey
      foreign key (refeicao_id) references public.refeicoes(id) on delete cascade;
  end if;
end
$$;

create index if not exists refeicoes_dia_id_idx on public.refeicoes (dia_id);
create index if not exists consumo_refeicao_id_idx on public.consumo (refeicao_id);
create index if not exists receita_ingredientes_receita_id_idx on public.receita_ingredientes (receita_id);

alter table public.alimentos enable row level security;
alter table public.dias enable row level security;
alter table public.refeicoes enable row level security;
alter table public.consumo enable row level security;
alter table public.receitas enable row level security;
alter table public.receita_ingredientes enable row level security;
alter table public.app_config enable row level security;

revoke all on public.alimentos, public.dias, public.refeicoes, public.consumo,
  public.receitas, public.receita_ingredientes, public.app_config
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.alimentos, public.dias, public.refeicoes, public.consumo,
  public.receitas, public.receita_ingredientes, public.app_config
  to service_role;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.app_config to service_role;

create or replace function public.save_app_state(p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_food jsonb;
  v_recipe jsonb;
  v_ingredient jsonb;
  v_day jsonb;
  v_meal jsonb;
  v_entry jsonb;
  v_day_id uuid;
  v_meal_id uuid;
  v_recipe_id uuid;
begin
  if jsonb_typeof(p_payload->'alimentos') is distinct from 'array'
     or jsonb_typeof(p_payload->'dias') is distinct from 'array'
     or jsonb_typeof(p_payload->'receitas') is distinct from 'array' then
    raise exception 'O estado precisa conter listas de alimentos, dias e receitas.';
  end if;

  if p_payload ? 'config'
     and jsonb_typeof(p_payload->'config'->'refeicoes') is distinct from 'array' then
    raise exception 'A configuração precisa conter uma lista de refeições.';
  end if;

  if p_payload ? 'config' then
    insert into public.app_config (id, refeicoes, updated_at)
    values ('global', p_payload->'config'->'refeicoes', now())
    on conflict (id) do update
      set refeicoes = excluded.refeicoes,
          updated_at = excluded.updated_at;
  end if;

  delete from public.dias where id is not null;
  delete from public.receitas where id is not null;
  delete from public.alimentos where id is not null;

  for v_food in select value from jsonb_array_elements(p_payload->'alimentos')
  loop
    insert into public.alimentos (
      id, nome, marca, calorias, carboidratos, proteina, gordura, preco_kg, unidades
    ) values (
      (v_food->>'id')::uuid,
      coalesce(v_food->>'nome', ''),
      coalesce(v_food->>'marca', ''),
      coalesce((v_food->>'calorias')::numeric, 0),
      coalesce((v_food->>'carboidratos')::numeric, 0),
      coalesce((v_food->>'proteina')::numeric, 0),
      coalesce((v_food->>'gordura')::numeric, 0),
      coalesce((v_food->>'preco_kg')::numeric, 0),
      coalesce(v_food->'unidades', '[]'::jsonb)
    );
  end loop;

  for v_recipe in select value from jsonb_array_elements(p_payload->'receitas')
  loop
    v_recipe_id := (v_recipe->>'id')::uuid;
    insert into public.receitas (id, nome, peso_final, porcoes, descricao, unidades)
    values (
      v_recipe_id,
      coalesce(v_recipe->>'nome', ''),
      coalesce((v_recipe->>'peso_final')::numeric, 0),
      coalesce((v_recipe->>'porcoes')::numeric, 1),
      coalesce(v_recipe->>'descricao', ''),
      coalesce(v_recipe->'unidades', '[]'::jsonb)
    );

    if jsonb_typeof(v_recipe->'ingredientes') is distinct from 'array' then
      raise exception 'Cada receita precisa conter uma lista de ingredientes.';
    end if;

    for v_ingredient in
      select value from jsonb_array_elements(v_recipe->'ingredientes')
    loop
      insert into public.receita_ingredientes (
        receita_id, alimento_id, nome, marca, quantidade,
        calorias_100g, carboidratos_100g, proteina_100g, gordura_100g, preco_kg
      ) values (
        v_recipe_id,
        nullif(v_ingredient->>'alimento_id', '')::uuid,
        coalesce(v_ingredient->>'nome', ''),
        coalesce(v_ingredient->>'marca', ''),
        coalesce((v_ingredient->>'quantidade')::numeric, 0),
        coalesce((v_ingredient->>'calorias_100g')::numeric, 0),
        coalesce((v_ingredient->>'carboidratos_100g')::numeric, 0),
        coalesce((v_ingredient->>'proteina_100g')::numeric, 0),
        coalesce((v_ingredient->>'gordura_100g')::numeric, 0),
        coalesce((v_ingredient->>'preco_kg')::numeric, 0)
      );
    end loop;
  end loop;

  for v_day in select value from jsonb_array_elements(p_payload->'dias')
  loop
    insert into public.dias (
      data, meta_calorias, meta_carboidratos, meta_proteina, meta_gordura
    ) values (
      (v_day->>'data')::date,
      coalesce((v_day->>'meta_calorias')::numeric, 1900),
      coalesce((v_day->>'meta_carboidratos')::numeric, 238),
      coalesce((v_day->>'meta_proteina')::numeric, 95),
      coalesce((v_day->>'meta_gordura')::numeric, 63)
    ) returning id into v_day_id;

    if jsonb_typeof(v_day->'refeicoes') is distinct from 'array' then
      raise exception 'Cada dia precisa conter uma lista de refeições.';
    end if;

    for v_meal in select value from jsonb_array_elements(v_day->'refeicoes')
    loop
      insert into public.refeicoes (dia_id, nome, ordem)
      values (
        v_day_id,
        coalesce(v_meal->>'nome', ''),
        coalesce((v_meal->>'ordem')::integer, 0)
      ) returning id into v_meal_id;

      for v_entry in
        select value
        from jsonb_array_elements(coalesce(v_meal->'consumo', '[]'::jsonb))
      loop
        insert into public.consumo (
          refeicao_id, alimento_id, nome, marca, quantidade,
          calorias_100g, carboidratos_100g, proteina_100g, gordura_100g, preco_kg,
          receita_id, ordem_na_refeicao, unidade, unidade_g
        ) values (
          v_meal_id,
          nullif(v_entry->>'alimento_id', '')::uuid,
          coalesce(v_entry->>'nome', ''),
          coalesce(v_entry->>'marca', ''),
          coalesce((v_entry->>'quantidade')::numeric, 0),
          coalesce((v_entry->>'calorias_100g')::numeric, 0),
          coalesce((v_entry->>'carboidratos_100g')::numeric, 0),
          coalesce((v_entry->>'proteina_100g')::numeric, 0),
          coalesce((v_entry->>'gordura_100g')::numeric, 0),
          coalesce((v_entry->>'preco_kg')::numeric, 0),
          nullif(v_entry->>'receita_id', '')::uuid,
          coalesce((v_entry->>'ordem_na_refeicao')::integer, 0),
          coalesce(v_entry->>'unidade', ''),
          coalesce((v_entry->>'unidade_g')::numeric, 0)
        );
      end loop;
    end loop;
  end loop;
end;
$$;

revoke all on function public.save_app_state(jsonb) from public, anon, authenticated;
grant execute on function public.save_app_state(jsonb) to service_role;

notify pgrst, 'reload schema';
