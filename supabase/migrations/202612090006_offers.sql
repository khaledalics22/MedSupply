-- Migration 6 of 8: product offers, provider/offer consistency, offer RPCs, eligible offer listing.

begin;

create table public.product_offers (
  provider_id uuid not null references public.providers (id) on delete restrict on update restrict,
  product_id uuid not null references public.products (id) on delete restrict on update restrict,
  consumer_price numeric(12, 2) not null,
  discount_percentage numeric(5, 2) not null,
  pharmacist_price numeric(12, 2) generated always as (
    round(consumer_price * (100 - discount_percentage) / 100, 2)
  ) stored,
  stock_quantity integer not null default 0,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint product_offers_pkey primary key (provider_id, product_id),
  constraint product_offers_consumer_price_nonnegative check (consumer_price >= 0),
  constraint product_offers_discount_range check (discount_percentage >= 0 and discount_percentage <= 100),
  constraint product_offers_stock_nonnegative check (stock_quantity >= 0)
);

create index product_offers_product_id_idx on public.product_offers (product_id);
create index product_offers_provider_available_idx on public.product_offers (provider_id) where is_available;

-- No delete trigger: unreferenced offers are deleted by RPC; the order_items foreign key
-- (created in migration 7) is the final protection for referenced offers.
create trigger product_offers_no_truncate
  before truncate on public.product_offers
  for each statement execute function public.medsupply_reject_mutation();

create trigger product_offers_set_updated_at
  before update on public.product_offers
  for each row execute function public.medsupply_set_updated_at();

create function public.medsupply_offers_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and (new.provider_id <> old.provider_id or new.product_id <> old.product_id or new.created_at <> old.created_at) then
    raise exception 'Offer identity is immutable' using errcode = '42501';
  end if;

  -- An offer can be (re-)enabled only while its provider is active and not deleted.
  if new.is_available and (tg_op = 'INSERT' or not old.is_available) then
    if not exists (
      select 1 from public.providers p
      where p.id = new.provider_id and p.status = 'active' and p.deleted_at is null
    ) then
      raise exception 'Offers can be available only while the provider is active' using errcode = '55000';
    end if;
  end if;
  return new;
end;
$$;

create trigger product_offers_guard
  before insert or update on public.product_offers
  for each row execute function public.medsupply_offers_guard();

-- Provider lifecycle cascade. Offers are locked in (provider_id, product_id) order, the same order
-- used by order creation and restoration, so concurrent transactions cannot deadlock.
create function public.medsupply_provider_cascade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
  from public.product_offers o
  where o.provider_id = new.id
  order by o.provider_id, o.product_id
  for update;

  update public.product_offers
  set is_available = false
  where provider_id = new.id and is_available;

  if new.deleted_at is not null and old.deleted_at is null then
    -- Referenced offers are retained (unavailable); the order_items foreign key backs this check.
    delete from public.product_offers o
    where o.provider_id = new.id
      and not exists (
        select 1 from public.order_items i
        where i.provider_id = o.provider_id and i.product_id = o.product_id
      );
  end if;
  return null;
end;
$$;

create trigger providers_cascade_offers
  after update of status, deleted_at on public.providers
  for each row
  when (
    (new.status = 'inactive' and old.status is distinct from 'inactive')
    or (new.deleted_at is not null and old.deleted_at is null)
  )
  execute function public.medsupply_provider_cascade();

-- JSON helpers

create function public.medsupply_jsonb_uuid(p_obj jsonb, p_key text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return public.medsupply_jsonb_text(p_obj, p_key, true)::uuid;
exception when invalid_text_representation then
  raise exception '% must be a valid uuid', p_key using errcode = '22023';
end;
$$;

create function public.medsupply_jsonb_boolean(p_obj jsonb, p_key text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(p_obj -> p_key) <> 'boolean' then
    raise exception '% must be true or false', p_key using errcode = '22023';
  end if;
  return (p_obj ->> p_key)::boolean;
end;
$$;

-- Locks the provider (shared) and then the offer (exclusive), the same order order creation uses.
create function public.medsupply_lock_offer(p_provider_id uuid, p_product_id uuid)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider public.providers%rowtype;
  v_offer public.product_offers%rowtype;
begin
  select * into v_provider from public.providers where id = p_provider_id for share;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_provider.deleted_at is not null then
    raise exception 'The provider is deleted; its offers cannot be changed' using errcode = '55000';
  end if;

  select * into v_offer
  from public.product_offers
  where provider_id = p_provider_id and product_id = p_product_id
  for update;
  if not found then
    raise exception 'Offer not found' using errcode = 'P0002';
  end if;
  return v_offer;
end;
$$;

-- Offer RPCs

create function public.create_offer(p_input jsonb)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider_id uuid;
  v_product_id uuid;
  v_price numeric;
  v_discount numeric := 0;
  v_stock integer := 0;
  v_available boolean := true;
  v_provider public.providers%rowtype;
  v_row public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();
  perform public.medsupply_jsonb_check_keys(p_input, array[
    'provider_id', 'product_id', 'consumer_price', 'discount_percentage', 'stock_quantity', 'is_available'
  ]);

  v_provider_id := public.medsupply_jsonb_uuid(p_input, 'provider_id');
  v_product_id := public.medsupply_jsonb_uuid(p_input, 'product_id');
  v_price := public.medsupply_jsonb_numeric(p_input, 'consumer_price', 0, 9999999999.99, 2);
  if p_input ? 'discount_percentage' then
    v_discount := public.medsupply_jsonb_numeric(p_input, 'discount_percentage', 0, 100, 2);
  end if;
  if p_input ? 'stock_quantity' then
    v_stock := public.medsupply_jsonb_integer(p_input, 'stock_quantity', 0, 2147483647);
  end if;
  if p_input ? 'is_available' then
    v_available := public.medsupply_jsonb_boolean(p_input, 'is_available');
  end if;

  select * into v_provider from public.providers where id = v_provider_id for share;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_provider.deleted_at is not null then
    raise exception 'Offers cannot be created for a deleted provider' using errcode = '55000';
  end if;
  if not exists (select 1 from public.products where id = v_product_id) then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  begin
    insert into public.product_offers (provider_id, product_id, consumer_price, discount_percentage, stock_quantity, is_available)
    values (v_provider_id, v_product_id, v_price, v_discount, v_stock, v_available)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'An offer for this provider and product already exists' using errcode = '23505';
  end;
  return v_row;
end;
$$;

-- Price and discount edits do not affect existing order snapshots.
create function public.update_offer(p_provider_id uuid, p_product_id uuid, p_changes jsonb)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.product_offers%rowtype;
  v_price numeric;
  v_discount numeric;
begin
  perform public.medsupply_require_admin();
  perform public.medsupply_jsonb_check_keys(p_changes, array['consumer_price', 'discount_percentage']);
  if p_changes = '{}'::jsonb then
    raise exception 'No changes supplied' using errcode = '22023';
  end if;

  v_row := public.medsupply_lock_offer(p_provider_id, p_product_id);
  v_price := v_row.consumer_price;
  v_discount := v_row.discount_percentage;

  if p_changes ? 'consumer_price' then
    v_price := public.medsupply_jsonb_numeric(p_changes, 'consumer_price', 0, 9999999999.99, 2);
  end if;
  if p_changes ? 'discount_percentage' then
    v_discount := public.medsupply_jsonb_numeric(p_changes, 'discount_percentage', 0, 100, 2);
  end if;

  update public.product_offers
  set consumer_price = v_price, discount_percentage = v_discount
  where provider_id = p_provider_id and product_id = p_product_id
  returning * into v_row;
  return v_row;
end;
$$;

-- Absolute stock value, not a delta.
create function public.set_offer_stock(p_provider_id uuid, p_product_id uuid, p_stock_quantity integer)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();
  if p_stock_quantity is null or p_stock_quantity < 0 then
    raise exception 'Stock quantity must be a non-negative integer' using errcode = '22023';
  end if;

  perform public.medsupply_lock_offer(p_provider_id, p_product_id);

  update public.product_offers set stock_quantity = p_stock_quantity
  where provider_id = p_provider_id and product_id = p_product_id
  returning * into v_row;
  return v_row;
end;
$$;

create function public.set_offer_availability(p_provider_id uuid, p_product_id uuid, p_is_available boolean)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();
  if p_is_available is null then
    raise exception 'p_is_available is required' using errcode = '22023';
  end if;

  perform public.medsupply_lock_offer(p_provider_id, p_product_id);

  update public.product_offers set is_available = p_is_available
  where provider_id = p_provider_id and product_id = p_product_id
  returning * into v_row;
  return v_row;
end;
$$;

-- Deletes an unreferenced offer; a referenced offer is kept and made unavailable.
create function public.remove_offer(p_provider_id uuid, p_product_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.medsupply_require_admin();
  perform public.medsupply_lock_offer(p_provider_id, p_product_id);

  if exists (
    select 1 from public.order_items i
    where i.provider_id = p_provider_id and i.product_id = p_product_id
  ) then
    update public.product_offers set is_available = false
    where provider_id = p_provider_id and product_id = p_product_id;
    return 'retained_unavailable';
  end if;

  delete from public.product_offers where provider_id = p_provider_id and product_id = p_product_id;
  return 'deleted';
end;
$$;

-- Pharmacist-facing offers: available, in stock, active non-deleted provider covering the caller's area.
create function public.list_eligible_offers(
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  provider_id uuid,
  provider_name text,
  provider_type public.provider_type,
  product_id uuid,
  product_name text,
  arabic_name text,
  strength text,
  dosage text,
  package_size text,
  description text,
  uses text,
  certification text,
  active_ingredient_ids uuid[],
  consumer_price numeric,
  discount_percentage numeric,
  pharmacist_price numeric,
  stock_quantity integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_area text;
  v_city text;
  v_gov text;
  v_search text;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  select p.area_id into v_area
  from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';
  if not found then
    raise exception 'Approved Pharmacist access required' using errcode = '42501';
  end if;

  if p_search is not null and length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;
  v_search := nullif(public.medsupply_canon(coalesce(p_search, '')), '');

  select g.city_id, g.governorate_id into v_city, v_gov
  from public.medsupply_geo_area_path(v_area) g
  where g.is_usable;
  if not found then
    return;
  end if;

  return query
  select o.provider_id, pv.name, pv.provider_type, o.product_id, pr.name, pr.arabic_name,
         pr.strength, pr.dosage, pr.package_size, pr.description, pr.uses, pr.certification,
         pr.active_ingredient_ids, o.consumer_price, o.discount_percentage, o.pharmacist_price,
         o.stock_quantity
  from public.product_offers o
  join public.providers pv on pv.id = o.provider_id
  join public.products pr on pr.id = o.product_id
  where o.is_available and o.stock_quantity > 0
    and pv.status = 'active' and pv.deleted_at is null
    and exists (
      select 1 from public.provider_delivery_areas d
      where d.provider_id = o.provider_id
        and (
          d.area_id = v_area
          or (d.area_id is null and d.city_id = v_city)
          or (d.city_id is null and d.governorate_id = v_gov)
        )
    )
    and (
      v_search is null
      or strpos(public.medsupply_canon(pr.name), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.arabic_name, '')), v_search) > 0
    )
  order by pr.name, pr.strength, pv.name, o.provider_id, o.product_id
  limit v_limit offset v_offset;
end;
$$;

-- Privileges and RLS

alter table public.product_offers enable row level security;
revoke all on table public.product_offers from public, anon, authenticated;
grant select on table public.product_offers to authenticated;

create policy product_offers_select_admin on public.product_offers
  for select to authenticated using (public.is_admin());

revoke all on function
  public.medsupply_offers_guard(),
  public.medsupply_provider_cascade(),
  public.medsupply_jsonb_uuid(jsonb, text),
  public.medsupply_jsonb_boolean(jsonb, text),
  public.medsupply_lock_offer(uuid, uuid),
  public.create_offer(jsonb),
  public.update_offer(uuid, uuid, jsonb),
  public.set_offer_stock(uuid, uuid, integer),
  public.set_offer_availability(uuid, uuid, boolean),
  public.remove_offer(uuid, uuid),
  public.list_eligible_offers(text, integer, integer)
from public, anon, authenticated;

grant execute on function
  public.create_offer(jsonb),
  public.update_offer(uuid, uuid, jsonb),
  public.set_offer_stock(uuid, uuid, integer),
  public.set_offer_availability(uuid, uuid, boolean),
  public.remove_offer(uuid, uuid),
  public.list_eligible_offers(text, integer, integer)
to authenticated;

commit;
