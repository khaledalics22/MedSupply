-- MedSupply database architecture, migration 1 of 8:
-- preflight checks, enumerations, and shared helper functions.
-- No object is dropped or altered here; the migration aborts if the target is not clean.

begin;

do $$
declare
  v_name text;
  v_pair text[];
  v_type text;
  v_schema text;
begin
  -- The new tables, types, and functions must not exist yet.
  foreach v_name in array array[
    'profiles', 'providers', 'products', 'active_ingredients',
    'provider_delivery_areas', 'product_offers', 'orders', 'order_items'
  ] loop
    if to_regclass(format('public.%I', v_name)) is not null then
      raise exception 'Preflight failed: public.% already exists. This migration set expects a clean database.', v_name;
    end if;
  end loop;

  foreach v_name in array array['user_role', 'account_status', 'provider_type', 'provider_status', 'order_status'] loop
    if exists (
      select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' and t.typname = v_name
    ) then
      raise exception 'Preflight failed: type public.% already exists.', v_name;
    end if;
  end loop;

  -- The preserved geography tables must exist with text keys.
  foreach v_pair slice 1 in array array[
    ['egypt_governorates', 'id'],
    ['egypt_cities', 'id'],
    ['egypt_cities', 'governorate_id'],
    ['egypt_areas', 'id'],
    ['egypt_areas', 'city_id']
  ] loop
    select c.data_type into v_type
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = v_pair[1] and c.column_name = v_pair[2];

    if v_type is null then
      raise exception 'Preflight failed: column public.%.% does not exist.', v_pair[1], v_pair[2];
    end if;
    if v_type <> 'text' then
      raise exception 'Preflight failed: column public.%.% has type %, expected text.', v_pair[1], v_pair[2], v_type;
    end if;
  end loop;

  foreach v_name in array array['egypt_governorates', 'egypt_cities', 'egypt_areas'] loop
    if not exists (
      select 1
      from pg_index i
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = format('public.%I', v_name)::regclass
        and i.indisprimary and i.indnatts = 1 and a.attname = 'id'
    ) then
      raise exception 'Preflight failed: public.% has no single-column primary key on id.', v_name;
    end if;
  end loop;

  -- UNIQUE NULLS NOT DISTINCT requires PostgreSQL 15 or newer.
  if current_setting('server_version_num')::integer < 150000 then
    raise exception 'Preflight failed: PostgreSQL 15 or newer is required (found %).', current_setting('server_version_num');
  end if;

  -- citext: use the installed schema; install into "extensions" only when absent.
  select n.nspname into v_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'citext';

  if v_schema is null then
    if not exists (select 1 from pg_namespace where nspname = 'extensions') then
      raise exception 'Preflight failed: citext is not installed and schema "extensions" does not exist.';
    end if;
    create extension citext with schema extensions;
  end if;
end $$;

create type public.user_role as enum ('admin', 'pharmacist');
create type public.account_status as enum ('pending', 'approved', 'rejected', 'inactive');
create type public.provider_type as enum ('store', 'manufacturer');
create type public.provider_status as enum ('active', 'inactive');
create type public.order_status as enum ('pending', 'confirmed', 'completed', 'rejected', 'cancelled');

-- Canonical form used for uniqueness only; stored display values are never rewritten.
create function public.medsupply_canon(p_value text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(normalize(p_value, NFKC), '\s+', ' ', 'g')))
$$;

create function public.medsupply_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.medsupply_reject_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% on public.% is not allowed', tg_op, tg_table_name
    using errcode = '42501';
end;
$$;

-- Strict JSON argument helpers shared by the RPCs.
create function public.medsupply_jsonb_check_keys(p_obj jsonb, p_allowed text[])
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
begin
  if p_obj is null or jsonb_typeof(p_obj) <> 'object' then
    raise exception 'Input must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_obj) loop
    if not (v_key = any (p_allowed)) then
      raise exception 'Unknown field: %', v_key using errcode = '22023';
    end if;
  end loop;
end;
$$;

-- Required text must be a nonblank string; optional text may be null or blank (stored as null).
create function public.medsupply_jsonb_text(p_obj jsonb, p_key text, p_required boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_value jsonb := p_obj -> p_key;
  v_text text;
begin
  if v_value is null or jsonb_typeof(v_value) = 'null' then
    if p_required then
      raise exception '% is required', p_key using errcode = '22023';
    end if;
    return null;
  end if;
  if jsonb_typeof(v_value) <> 'string' then
    raise exception '% must be a string', p_key using errcode = '22023';
  end if;
  v_text := btrim(v_value #>> '{}');
  if v_text = '' then
    if p_required then
      raise exception '% must not be blank', p_key using errcode = '22023';
    end if;
    return null;
  end if;
  return v_text;
end;
$$;

-- Accepts a JSON number or a plain decimal string; rejects NaN, Infinity, exponents, and excess scale.
create function public.medsupply_jsonb_numeric(
  p_obj jsonb, p_key text, p_min numeric, p_max numeric, p_scale integer
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_value jsonb := p_obj -> p_key;
  v_text text;
  v_number numeric;
begin
  if v_value is null or jsonb_typeof(v_value) = 'null' then
    raise exception '% is required', p_key using errcode = '22023';
  end if;
  if jsonb_typeof(v_value) = 'number' then
    v_text := v_value #>> '{}';
  elsif jsonb_typeof(v_value) = 'string' then
    v_text := btrim(v_value #>> '{}');
  else
    raise exception '% must be a number', p_key using errcode = '22023';
  end if;
  if v_text !~ '^-?[0-9]+(\.[0-9]+)?$' then
    raise exception '% must be a plain decimal number', p_key using errcode = '22023';
  end if;
  v_number := v_text::numeric;
  if scale(v_number) > p_scale then
    raise exception '% allows at most % decimal places', p_key, p_scale using errcode = '22023';
  end if;
  if v_number < p_min or v_number > p_max then
    raise exception '% must be between % and %', p_key, p_min, p_max using errcode = '22023';
  end if;
  return v_number;
end;
$$;

create function public.medsupply_jsonb_integer(p_obj jsonb, p_key text, p_min integer, p_max integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_number numeric;
begin
  v_number := public.medsupply_jsonb_numeric(p_obj, p_key, p_min, p_max, 0);
  return v_number::integer;
end;
$$;

revoke all on function
  public.medsupply_canon(text),
  public.medsupply_set_updated_at(),
  public.medsupply_reject_mutation(),
  public.medsupply_jsonb_check_keys(jsonb, text[]),
  public.medsupply_jsonb_text(jsonb, text, boolean),
  public.medsupply_jsonb_numeric(jsonb, text, numeric, numeric, integer),
  public.medsupply_jsonb_integer(jsonb, text, integer, integer)
from public, anon, authenticated;

-- Used inside generated columns and index expressions, which run as the table owner.
grant execute on function public.medsupply_canon(text) to authenticated;

commit;
