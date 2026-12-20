-- Migration 5 of 8: catalog tables (products and active ingredients).
-- No import objects and no application write path are created in this phase.

begin;

create table public.active_ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (public.medsupply_canon(name)) stored not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint active_ingredients_name_nonblank check (btrim(name) <> ''),
  constraint active_ingredients_normalized_name_key unique (normalized_name)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  strength text not null,
  package_size text not null,
  arabic_name text,
  description text,
  dosage text,
  uses text,
  barcode text,
  source_id text,
  source_slug text,
  certification text,
  active_ingredient_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint products_name_nonblank check (btrim(name) <> ''),
  constraint products_strength_nonblank check (btrim(strength) <> ''),
  constraint products_package_size_nonblank check (btrim(package_size) <> '')
);

-- Canonical identity: case and whitespace differences cannot create duplicate products.
create unique index products_identity_canonical_idx on public.products (
  public.medsupply_canon(name),
  public.medsupply_canon(strength),
  public.medsupply_canon(package_size)
);
create index products_active_ingredient_ids_idx on public.products using gin (active_ingredient_ids);

-- A foreign key cannot validate array elements, so a trigger does.
create function public.medsupply_products_validate_ingredients()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_distinct integer;
  v_found integer;
begin
  if new.active_ingredient_ids is null then
    raise exception 'active_ingredient_ids must not be null' using errcode = '23502';
  end if;
  if coalesce(array_ndims(new.active_ingredient_ids), 1) > 1 then
    raise exception 'active_ingredient_ids must be a one-dimensional array' using errcode = '23514';
  end if;

  v_total := coalesce(cardinality(new.active_ingredient_ids), 0);
  if v_total = 0 then
    return new;
  end if;

  if array_position(new.active_ingredient_ids, null) is not null then
    raise exception 'active_ingredient_ids must not contain null elements' using errcode = '23514';
  end if;

  select count(distinct x) into v_distinct from unnest(new.active_ingredient_ids) as x;
  if v_distinct <> v_total then
    raise exception 'active_ingredient_ids must not contain duplicates' using errcode = '23514';
  end if;

  -- Key-share locks stop a referenced ingredient from being removed before commit.
  with locked as (
    select ai.id
    from public.active_ingredients ai
    where ai.id = any (new.active_ingredient_ids)
    order by ai.id
    for key share
  )
  select count(*) into v_found from locked;

  if v_found <> v_total then
    raise exception 'active_ingredient_ids references an ingredient that does not exist' using errcode = '23503';
  end if;
  return new;
end;
$$;

create function public.medsupply_catalog_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'Catalog ids are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger products_validate_ingredients
  before insert or update of active_ingredient_ids on public.products
  for each row execute function public.medsupply_products_validate_ingredients();

create trigger products_guard
  before update on public.products
  for each row execute function public.medsupply_catalog_guard();
create trigger active_ingredients_guard
  before update on public.active_ingredients
  for each row execute function public.medsupply_catalog_guard();

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.medsupply_set_updated_at();
create trigger active_ingredients_set_updated_at
  before update on public.active_ingredients
  for each row execute function public.medsupply_set_updated_at();

create trigger products_no_delete
  before delete on public.products
  for each row execute function public.medsupply_reject_mutation();
create trigger products_no_truncate
  before truncate on public.products
  for each statement execute function public.medsupply_reject_mutation();
create trigger active_ingredients_no_delete
  before delete on public.active_ingredients
  for each row execute function public.medsupply_reject_mutation();
create trigger active_ingredients_no_truncate
  before truncate on public.active_ingredients
  for each statement execute function public.medsupply_reject_mutation();

-- Privileges and RLS: Admin reads directly; Pharmacists reach the catalog only through offer RPCs.

alter table public.products enable row level security;
alter table public.active_ingredients enable row level security;
revoke all on table public.products, public.active_ingredients from public, anon, authenticated;
grant select on table public.products, public.active_ingredients to authenticated;

create policy products_select_admin on public.products
  for select to authenticated using (public.is_admin());

create policy active_ingredients_select_admin on public.active_ingredients
  for select to authenticated using (public.is_admin());

revoke all on function
  public.medsupply_products_validate_ingredients(),
  public.medsupply_catalog_guard()
from public, anon, authenticated;

commit;
