-- Migration 2 of 8: geography access. Policies, grants, and read helpers only.
-- The three geography tables keep their definitions and data; nothing is inserted, updated, or deleted.

begin;

do $$
declare
  v_table text;
  v_type text;
  v_has_active boolean;
  v_pol record;
  v_remaining text;
begin
  foreach v_table in array array['egypt_governorates', 'egypt_cities', 'egypt_areas'] loop
    select c.data_type into v_type
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = v_table and c.column_name = 'is_active';

    if v_type is not null and v_type <> 'boolean' then
      raise exception 'public.%.is_active exists but is %, expected boolean.', v_table, v_type;
    end if;
    v_has_active := v_type is not null;

    execute format('alter table public.%I enable row level security', v_table);

    -- Remove policies that could allow client writes, plus the one this migration owns.
    for v_pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = v_table
        and (cmd <> 'SELECT' or policyname = v_table || '_select_public')
    loop
      execute format('drop policy %I on public.%I', v_pol.policyname, v_table);
    end loop;

    -- Table-level REVOKE also removes matching column-level privileges.
    execute format('revoke all on table public.%I from public, anon, authenticated', v_table);
    execute format('grant select on table public.%I to anon, authenticated', v_table);

    execute format(
      'create policy %I on public.%I for select to anon, authenticated using (%s)',
      v_table || '_select_public', v_table,
      case when v_has_active then 'is_active = true' else 'true' end
    );

    select string_agg(policyname, ', ') into v_remaining
    from pg_policies
    where schemaname = 'public' and tablename = v_table and policyname <> v_table || '_select_public';
    if v_remaining is not null then
      raise notice 'public.% keeps pre-existing SELECT policies (not modified): %', v_table, v_remaining;
    end if;
  end loop;
end $$;

-- Read helpers are generated so that is_active is referenced only on tables that actually have it.
do $$
declare
  v_gov text := '';
  v_city text := '';
  v_area text := '';
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'egypt_governorates' and column_name = 'is_active') then
    v_gov := ' and g.is_active';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'egypt_cities' and column_name = 'is_active') then
    v_city := ' and c.is_active';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'egypt_areas' and column_name = 'is_active') then
    v_area := ' and a.is_active';
  end if;

  -- True when the governorate/city/area path exists, is consistent, and is usable.
  execute format($f$
    create function public.medsupply_geo_path_valid(
      p_governorate_id text, p_city_id text, p_area_id text
    )
    returns boolean
    language sql
    stable
    security definer
    set search_path = ''
    as $b$
      select exists (
               select 1 from public.egypt_governorates g
               where g.id = p_governorate_id%1$s
             )
         and (p_city_id is null or exists (
               select 1 from public.egypt_cities c
               where c.id = p_city_id and c.governorate_id = p_governorate_id%2$s
             ))
         and (p_area_id is null or (p_city_id is not null and exists (
               select 1 from public.egypt_areas a
               where a.id = p_area_id and a.city_id = p_city_id%3$s
             )))
    $b$
  $f$, v_gov, v_city, v_area);

  -- Resolves an area to its city and governorate; is_usable is false when any level is inactive.
  execute format($f$
    create function public.medsupply_geo_area_path(p_area_id text)
    returns table (city_id text, governorate_id text, is_usable boolean)
    language sql
    stable
    security definer
    set search_path = ''
    as $b$
      select a.city_id, c.governorate_id, true%1$s
      from public.egypt_areas a
      join public.egypt_cities c on c.id = a.city_id
      join public.egypt_governorates g on g.id = c.governorate_id
      where a.id = p_area_id
    $b$
  $f$, v_gov || v_city || v_area);
end $$;

revoke all on function
  public.medsupply_geo_path_valid(text, text, text),
  public.medsupply_geo_area_path(text)
from public, anon, authenticated;

commit;
