-- Unlimited stock support and atomic admin bulk offer RPC foundation.

begin;

-- Stock model: NULL means unlimited; positive means finite; zero means out of stock.
-- Existing zero values are intentionally preserved and existing non-zero values are unchanged.
alter table public.product_offers
  alter column stock_quantity drop not null,
  alter column stock_quantity drop default;

alter table public.product_offers
  drop constraint if exists product_offers_stock_nonnegative;

alter table public.product_offers
  add constraint product_offers_stock_nonnegative
  check (stock_quantity is null or stock_quantity >= 0);

-- Recreate the offer guard so zero stock cannot be available and NULL/positive stock
-- is available only while the provider lifecycle permits it.
create or replace function public.medsupply_offers_guard()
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

  if new.stock_quantity is not null and new.stock_quantity < 0 then
    raise exception 'Stock quantity cannot be negative' using errcode = '22023';
  end if;

  if new.stock_quantity = 0 then
    new.is_available := false;
  end if;

  if new.is_available then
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

-- Enforce the zero-stock availability invariant for existing offers.
update public.product_offers
set is_available = false
where stock_quantity = 0
  and is_available is distinct from false;

-- Default new single-offer creation to unlimited stock. Explicit 0 remains finite/out of stock.
create or replace function public.create_offer(p_input jsonb)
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
  v_stock integer;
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
    if jsonb_typeof(p_input -> 'stock_quantity') = 'null' then
      v_stock := null;
    elsif jsonb_typeof(p_input -> 'stock_quantity') <> 'number' then
      raise exception 'stock_quantity must be null or a non-negative integer' using errcode = '22023';
    else
      v_stock := public.medsupply_jsonb_integer(p_input, 'stock_quantity', 0, 2147483647);
    end if;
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
  elsif v_provider.status <> 'active' then
    raise exception 'Offers can be available only while the provider is active' using errcode = '55000';
  end if;
  if not exists (select 1 from public.products where id = v_product_id) then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  if v_stock = 0 then
    v_available := false;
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

-- Absolute stock update. NULL means unlimited; 0 means out of stock; positive is finite.
create or replace function public.set_offer_stock(p_provider_id uuid, p_product_id uuid, p_stock_quantity integer)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();
  if p_stock_quantity is not null and p_stock_quantity < 0 then
    raise exception 'Stock quantity cannot be negative' using errcode = '22023';
  end if;

  v_row := public.medsupply_lock_offer(p_provider_id, p_product_id);

  update public.product_offers
  set stock_quantity = p_stock_quantity,
      is_available = case
        when p_stock_quantity = 0 then false
        else v_row.is_available
      end
  where provider_id = p_provider_id and product_id = p_product_id
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.medsupply_lock_offer(p_provider_id uuid, p_product_id uuid)
returns public.product_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider public.providers%rowtype;
  v_offer public.product_offers%rowtype;
begin
  select * into v_provider
  from public.providers
  where id = p_provider_id
  for share;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_provider.deleted_at is not null or v_provider.status <> 'active' then
    raise exception 'The provider is inactive or deleted; its offers cannot be changed' using errcode = '55000';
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

create or replace function public.set_offer_availability(p_provider_id uuid, p_product_id uuid, p_is_available boolean)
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

  v_row := public.medsupply_lock_offer(p_provider_id, p_product_id);
  if p_is_available and v_row.stock_quantity = 0 then
    raise exception 'A zero-stock offer cannot be available' using errcode = '55000';
  end if;

  update public.product_offers set is_available = p_is_available
  where provider_id = p_provider_id and product_id = p_product_id
  returning * into v_row;
  return v_row;
end;
$$;

-- A zero-stock offer is never eligible.
create or replace function public.list_eligible_offers(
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
  if not found then raise exception 'Approved Pharmacist access required' using errcode = '42501'; end if;

  if p_search is not null and length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;
  v_search := nullif(public.medsupply_canon(coalesce(p_search, '')), '');

  select g.city_id, g.governorate_id into v_city, v_gov
  from public.medsupply_geo_area_path(v_area) g
  where g.is_usable;
  if not found then return; end if;

  return query
  select o.provider_id, pv.name, pv.provider_type, o.product_id, pr.name, pr.arabic_name,
         pr.strength, pr.dosage, pr.package_size, pr.description, pr.uses, pr.certification,
         pr.active_ingredient_ids, o.consumer_price, o.discount_percentage, o.pharmacist_price,
         o.stock_quantity
  from public.product_offers o
  join public.providers pv on pv.id = o.provider_id
  join public.products pr on pr.id = o.product_id
  where o.is_available and (o.stock_quantity is null or o.stock_quantity > 0)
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
      or strpos(public.medsupply_canon(coalesce(pr.barcode, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.dosage, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.strength, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.package_size, '')), v_search) > 0
      or strpos(public.medsupply_canon(pv.name), v_search) > 0
      or exists (select 1 from unnest(pr.active_ingredient_ids) as ingredient_id(id) join public.active_ingredients ai on ai.id=ingredient_id.id where strpos(public.medsupply_canon(ai.name),v_search)>0)
    )
  order by pr.name, pr.strength, pv.name, o.provider_id, o.product_id
  limit v_limit offset v_offset;
end;
$$;

-- Atomic add/update RPC.
create or replace function public.bulk_upsert_provider_offers(p_provider_id uuid, p_offers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_provider public.providers%rowtype;
  v_elem jsonb;
  v_product_id uuid;
  v_price numeric;
  v_discount numeric;
  v_stock integer;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_existing public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();

  select * into v_provider
  from public.providers
  where id = p_provider_id
  for update;
  if not found then raise exception 'Provider not found' using errcode = 'P0002'; end if;
  if v_provider.deleted_at is not null or v_provider.status <> 'active' then
    raise exception 'Bulk offers require an active, non-deleted provider' using errcode = '55000';
  end if;

  if p_offers is null or jsonb_typeof(p_offers) <> 'array' then
    raise exception 'p_offers must be a JSON array' using errcode = '22023';
  end if;

  -- Complete JSON validation pass before any mutations.
  for v_elem in select value from jsonb_array_elements(p_offers) loop
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'Each offer must be a JSON object' using errcode = '22023';
    end if;
    perform public.medsupply_jsonb_check_keys(v_elem, array['product_id', 'consumer_price', 'discount_percentage', 'stock_quantity']);
    v_product_id := public.medsupply_jsonb_uuid(v_elem, 'product_id');
    v_price := public.medsupply_jsonb_numeric(v_elem, 'consumer_price', 0, 9999999999.99, 2);
    v_discount := public.medsupply_jsonb_numeric(v_elem, 'discount_percentage', 0, 100, 2);

    if v_elem -> 'stock_quantity' is null or jsonb_typeof(v_elem -> 'stock_quantity') = 'null' then
      v_stock := null;
    elsif jsonb_typeof(v_elem -> 'stock_quantity') <> 'number' then
      raise exception 'stock_quantity must be null or a non-negative integer' using errcode = '22023';
    else
      v_stock := public.medsupply_jsonb_integer(v_elem, 'stock_quantity', 0, 2147483647);
    end if;

    if not exists (select 1 from public.products where id = v_product_id) then
      raise exception 'Product not found: %', v_product_id using errcode = 'P0002';
    end if;
  end loop;

  if exists (
    select 1
    from (select (e.value ->> 'product_id')::uuid as product_id
          from jsonb_array_elements(p_offers) e) d
    group by product_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate product IDs are not allowed' using errcode = '23505';
  end if;

  perform 1
  from public.product_offers o
  join jsonb_to_recordset(p_offers) r(product_id uuid)
    on r.product_id = o.product_id
  where o.provider_id = p_provider_id
  order by o.provider_id, o.product_id
  for update of o;

  -- Mutation pass; all validation above has completed.
  for v_elem in select value from jsonb_array_elements(p_offers) loop
    v_product_id := public.medsupply_jsonb_uuid(v_elem, 'product_id');
    v_price := public.medsupply_jsonb_numeric(v_elem, 'consumer_price', 0, 9999999999.99, 2);
    v_discount := public.medsupply_jsonb_numeric(v_elem, 'discount_percentage', 0, 100, 2);
    if v_elem -> 'stock_quantity' is null or jsonb_typeof(v_elem -> 'stock_quantity') = 'null' then
      v_stock := null;
    elsif jsonb_typeof(v_elem -> 'stock_quantity') <> 'number' then
      raise exception 'stock_quantity must be null or a non-negative integer' using errcode = '22023';
    else
      v_stock := public.medsupply_jsonb_integer(v_elem, 'stock_quantity', 0, 2147483647);
    end if;

    select * into v_existing
    from public.product_offers
    where provider_id = p_provider_id and product_id = v_product_id;

    if not found then
      insert into public.product_offers
        (provider_id, product_id, consumer_price, discount_percentage, stock_quantity, is_available)
      values
        (p_provider_id, v_product_id, v_price, v_discount, v_stock,
         case when v_stock = 0 then false else true end);
      v_inserted := v_inserted + 1;
    elsif v_existing.consumer_price is distinct from v_price
       or v_existing.discount_percentage is distinct from v_discount
       or v_existing.stock_quantity is distinct from v_stock
       or (v_stock = 0 and v_existing.is_available) then
      update public.product_offers
      set consumer_price = v_price,
          discount_percentage = v_discount,
          stock_quantity = v_stock,
          is_available = case
            when v_stock = 0 then false
            else v_existing.is_available
          end
      where provider_id = p_provider_id and product_id = v_product_id;
      v_updated := v_updated + 1;
    else
      v_unchanged := v_unchanged + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted,
    'updated', v_updated,
    'deleted', 0,
    'retained', 0,
    'unavailable', 0,
    'unchanged', v_unchanged,
    'rejected', 0
  );
end;
$$;

-- Atomic replace RPC. Referenced absent offers are retained unavailable; unreferenced absent offers are deleted.
create or replace function public.bulk_replace_provider_offers(p_provider_id uuid, p_offers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_provider public.providers%rowtype;
  v_elem jsonb;
  v_product_id uuid;
  v_price numeric;
  v_discount numeric;
  v_stock integer;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_deleted integer := 0;
  v_retained integer := 0;
  v_unavailable integer := 0;
  v_existing public.product_offers%rowtype;
begin
  perform public.medsupply_require_admin();
  if p_offers is null or jsonb_typeof(p_offers) <> 'array' then
    raise exception 'p_offers must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_offers) = 0 then
    raise exception 'p_offers must contain at least one offer; use upsert to leave absent offers unchanged' using errcode = '22023';
  end if;

  select * into v_provider from public.providers where id = p_provider_id for update;
  if not found then raise exception 'Provider not found' using errcode = 'P0002'; end if;
  if v_provider.deleted_at is not null or v_provider.status <> 'active' then
    raise exception 'Bulk offers require an active, non-deleted provider' using errcode = '55000';
  end if;

  for v_elem in select value from jsonb_array_elements(p_offers) loop
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'Each offer must be a JSON object' using errcode = '22023';
    end if;
    perform public.medsupply_jsonb_check_keys(v_elem, array['product_id', 'consumer_price', 'discount_percentage', 'stock_quantity']);
    v_product_id := public.medsupply_jsonb_uuid(v_elem, 'product_id');
    v_price := public.medsupply_jsonb_numeric(v_elem, 'consumer_price', 0, 9999999999.99, 2);
    v_discount := public.medsupply_jsonb_numeric(v_elem, 'discount_percentage', 0, 100, 2);
    if v_elem -> 'stock_quantity' is null or jsonb_typeof(v_elem -> 'stock_quantity') = 'null' then
      v_stock := null;
    elsif jsonb_typeof(v_elem -> 'stock_quantity') <> 'number' then
      raise exception 'stock_quantity must be null or a non-negative integer' using errcode = '22023';
    else
      v_stock := public.medsupply_jsonb_integer(v_elem, 'stock_quantity', 0, 2147483647);
    end if;

    if not exists (select 1 from public.products where id = v_product_id) then
      raise exception 'Product not found: %', v_product_id using errcode = 'P0002';
    end if;
  end loop;

  if exists (
    select 1
    from (select (e.value ->> 'product_id')::uuid as product_id
          from jsonb_array_elements(p_offers) e) d
    group by product_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate product IDs are not allowed' using errcode = '23505';
  end if;

  perform 1
  from public.product_offers o
  where o.provider_id = p_provider_id
  order by o.provider_id, o.product_id
  for update;

  for v_elem in select value from jsonb_array_elements(p_offers) loop
    v_product_id := public.medsupply_jsonb_uuid(v_elem, 'product_id');
    v_price := public.medsupply_jsonb_numeric(v_elem, 'consumer_price', 0, 9999999999.99, 2);
    v_discount := public.medsupply_jsonb_numeric(v_elem, 'discount_percentage', 0, 100, 2);
    if v_elem -> 'stock_quantity' is null or jsonb_typeof(v_elem -> 'stock_quantity') = 'null' then
      v_stock := null;
    elsif jsonb_typeof(v_elem -> 'stock_quantity') <> 'number' then
      raise exception 'stock_quantity must be null or a non-negative integer' using errcode = '22023';
    else
      v_stock := public.medsupply_jsonb_integer(v_elem, 'stock_quantity', 0, 2147483647);
    end if;

    select * into v_existing
    from public.product_offers
    where provider_id = p_provider_id and product_id = v_product_id;

    if not found then
      insert into public.product_offers
        (provider_id, product_id, consumer_price, discount_percentage, stock_quantity, is_available)
      values
        (p_provider_id, v_product_id, v_price, v_discount, v_stock,
         case when v_stock = 0 then false else true end);
      v_inserted := v_inserted + 1;
    else
      update public.product_offers
      set consumer_price = v_price,
          discount_percentage = v_discount,
          stock_quantity = v_stock,
          is_available = case
            when v_stock = 0 then false
            else v_existing.is_available
          end
      where provider_id = p_provider_id and product_id = v_product_id;
      v_updated := v_updated + 1;
    end if;
  end loop;

  for v_existing in
    select o.*
    from public.product_offers o
    where o.provider_id = p_provider_id
      and not exists (
        select 1 from jsonb_array_elements(p_offers) e
        where (e.value ->> 'product_id')::uuid = o.product_id
      )
    order by o.provider_id, o.product_id
  loop
    if exists (
      select 1 from public.order_items i
      where i.provider_id = v_existing.provider_id and i.product_id = v_existing.product_id
    ) then
      update public.product_offers
      set is_available = false
      where provider_id = v_existing.provider_id and product_id = v_existing.product_id;
      v_retained := v_retained + 1;
      v_unavailable := v_unavailable + 1;
    else
      delete from public.product_offers
      where provider_id = v_existing.provider_id and product_id = v_existing.product_id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'inserted', v_inserted,
    'updated', v_updated,
    'deleted', v_deleted,
    'retained', v_retained,
    'unavailable', v_unavailable,
    'unchanged', 0,
    'rejected', 0
  );
end;
$$;

-- Revoke all direct bulk-RPC execution, then grant only to authenticated callers.
revoke all on function public.bulk_upsert_provider_offers(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.bulk_replace_provider_offers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.bulk_upsert_provider_offers(uuid, jsonb) to authenticated;
grant execute on function public.bulk_replace_provider_offers(uuid, jsonb) to authenticated;

-- Revoke direct helper execution while preserving internal calls from security-definer entry points.
revoke all on function public.medsupply_lock_offer(uuid, uuid) from public, anon, authenticated;

-- Stock-aware explicit pharmacist read RPCs.
create or replace function public.search_catalog_products(p_search text default null, p_limit integer default 25, p_offset integer default 0)
returns table(id uuid,name text,arabic_name text,description text,dosage text,strength text,package_size text,barcode text,uses text,certification text,category text,active_ingredient_ids uuid[],active_ingredient_names text[],available_offer_count bigint,available_offers jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare v_search text; v_limit integer; v_offset integer; v_area text; v_city text; v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then raise exception 'Approved Pharmacist or Admin access required' using errcode='42501'; end if;
  if p_offset is not null and p_offset > 100000 then raise exception 'Offset is too large; maximum offset is 100000' using errcode='22023'; end if;
  if p_search is not null and length(p_search)>100 then raise exception 'Search text is too long' using errcode='22023'; end if;
  v_limit:=least(greatest(coalesce(p_limit,25),1),100); v_offset:=greatest(coalesce(p_offset,0),0);
  v_search:=nullif(public.medsupply_canon(coalesce(p_search,'')), '');
  if public.is_approved_pharmacist() then
    select p.area_id into v_area from public.profiles p where p.id=(select auth.uid()) and p.role='pharmacist' and p.account_status='approved';
    select g.city_id,g.governorate_id into v_city,v_gov from public.medsupply_geo_area_path(v_area) g where g.is_usable;
  end if;
  return query
  with searched as (
    select pr.* from public.products pr
    where v_search is null or strpos(public.medsupply_canon(pr.name),v_search)>0
      or strpos(public.medsupply_canon(coalesce(pr.arabic_name,'')),v_search)>0
      or strpos(public.medsupply_canon(coalesce(pr.barcode,'')),v_search)>0
      or strpos(public.medsupply_canon(coalesce(pr.dosage,'')),v_search)>0
      or strpos(public.medsupply_canon(coalesce(pr.strength,'')),v_search)>0
      or strpos(public.medsupply_canon(coalesce(pr.package_size,'')),v_search)>0
      or exists (
        select 1 from unnest(pr.active_ingredient_ids) as ingredient_id(id)
        join public.active_ingredients ai on ai.id=ingredient_id.id
        where strpos(public.medsupply_canon(ai.name),v_search)>0
      )
  ), ingredient_names as (
    select pr.id,array_agg(ai.name order by ai.name) filter(where ai.id is not null) names
    from searched pr left join lateral unnest(pr.active_ingredient_ids) ingredient_id(id) on true
    left join public.active_ingredients ai on ai.id=ingredient_id.id group by pr.id
  ), offer_data as (
    select pr.id product_id,count(pv.id) offer_count,
      coalesce(jsonb_agg(jsonb_build_object('provider_id',pv.id,'provider_name',pv.name,'provider_type',pv.provider_type,'consumer_price',o.consumer_price,'discount_percentage',o.discount_percentage,'pharmacist_price',o.pharmacist_price,'stock_quantity',o.stock_quantity,'is_available',o.is_available) order by pv.name,pv.id) filter(where pv.id is not null),'[]'::jsonb) offers
    from searched pr left join public.product_offers o on o.product_id=pr.id and o.is_available and (o.stock_quantity is null or o.stock_quantity>0)
    left join public.providers pv on pv.id=o.provider_id and pv.status='active' and pv.deleted_at is null
      and (public.is_admin() or exists(select 1 from public.provider_delivery_areas d where d.provider_id=pv.id and (d.area_id=v_area or (d.area_id is null and d.city_id=v_city) or (d.city_id is null and d.governorate_id=v_gov))))
    group by pr.id
  )
  select pr.id,pr.name,pr.arabic_name,pr.description,pr.dosage,pr.strength,pr.package_size,pr.barcode,pr.uses,pr.certification,pr.category,pr.active_ingredient_ids,
    coalesce(
      (
        select array_agg(ai.name order by ai.name)
        from unnest(pr.active_ingredient_ids) ingredient_id(id)
        join public.active_ingredients ai on ai.id = ingredient_id.id
      ),
      array[]::text[]
    ),coalesce(od.offer_count,0),coalesce(od.offers,'[]'::jsonb)
  from searched pr left join ingredient_names in_names on in_names.id=pr.id left join offer_data od on od.product_id=pr.id
  order by pr.name,pr.id limit v_limit offset v_offset;
end;
$$;

create or replace function public.search_eligible_offers(p_search text default null,p_limit integer default 25,p_offset integer default 0)
returns table(provider_id uuid,provider_name text,provider_type public.provider_type,product_id uuid,product_name text,arabic_name text,strength text,dosage text,package_size text,barcode text,description text,uses text,certification text,category text,active_ingredient_ids uuid[],active_ingredient_names text[],consumer_price numeric,discount_percentage numeric,pharmacist_price numeric,stock_quantity integer,is_available boolean)
language plpgsql stable security definer set search_path=''
as $$
declare v_search text; v_limit integer; v_offset integer; v_area text; v_city text; v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then raise exception 'Approved Pharmacist or Admin access required' using errcode='42501'; end if;
  if p_offset is not null and p_offset>100000 then raise exception 'Offset is too large; maximum offset is 100000' using errcode='22023'; end if;
  if p_search is not null and length(p_search)>100 then raise exception 'Search text is too long' using errcode='22023'; end if;
  v_limit:=least(greatest(coalesce(p_limit,25),1),100); v_offset:=greatest(coalesce(p_offset,0),0); v_search:=nullif(public.medsupply_canon(coalesce(p_search,'')), '');
  if public.is_approved_pharmacist() then
    select p.area_id into v_area from public.profiles p where p.id=(select auth.uid()) and p.role='pharmacist' and p.account_status='approved';
    select g.city_id,g.governorate_id into v_city,v_gov from public.medsupply_geo_area_path(v_area) g where g.is_usable;
  end if;
  return query
  select o.provider_id,pv.name,pv.provider_type,o.product_id,pr.name,pr.arabic_name,pr.strength,pr.dosage,pr.package_size,pr.barcode,pr.description,pr.uses,pr.certification,pr.category,pr.active_ingredient_ids,
    coalesce((select array_agg(ai.name order by ai.name) from unnest(pr.active_ingredient_ids) ingredient_id(id) join public.active_ingredients ai on ai.id=ingredient_id.id),array[]::text[]),
    o.consumer_price,o.discount_percentage,o.pharmacist_price,o.stock_quantity,o.is_available
  from public.product_offers o join public.providers pv on pv.id=o.provider_id join public.products pr on pr.id=o.product_id
  where o.is_available and (o.stock_quantity is null or o.stock_quantity>0) and pv.status='active' and pv.deleted_at is null
    and (public.is_admin() or exists(select 1 from public.provider_delivery_areas d where d.provider_id=pv.id and (d.area_id=v_area or (d.area_id is null and d.city_id=v_city) or (d.city_id is null and d.governorate_id=v_gov))))
    and (v_search is null or strpos(public.medsupply_canon(pr.name),v_search)>0 or strpos(public.medsupply_canon(coalesce(pr.arabic_name,'')),v_search)>0 or strpos(public.medsupply_canon(coalesce(pr.barcode,'')),v_search)>0 or strpos(public.medsupply_canon(coalesce(pr.dosage,'')),v_search)>0 or strpos(public.medsupply_canon(coalesce(pr.strength,'')),v_search)>0 or strpos(public.medsupply_canon(coalesce(pr.package_size,'')),v_search)>0 or strpos(public.medsupply_canon(pv.name),v_search)>0
      or exists (select 1 from unnest(pr.active_ingredient_ids) as ingredient_id(id) join public.active_ingredients ai on ai.id=ingredient_id.id where strpos(public.medsupply_canon(ai.name),v_search)>0))
  order by pr.name,pr.strength,pv.name,pv.id,pr.id limit v_limit offset v_offset;
end;
$$;

create or replace function public.search_product_alternatives(p_source_product_id uuid,p_limit integer default 25,p_offset integer default 0)
returns table(match_level integer,id uuid,name text,arabic_name text,description text,dosage text,strength text,package_size text,barcode text,uses text,certification text,category text,active_ingredient_ids uuid[],active_ingredient_names text[],available_offer_count bigint,available_offers jsonb)
language plpgsql stable security definer set search_path=''
as $$
declare v_limit integer; v_offset integer; v_source public.products%rowtype; v_area text; v_city text; v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then raise exception 'Approved Pharmacist or Admin access required' using errcode='42501'; end if;
  if p_offset is not null and p_offset>100000 then raise exception 'Offset is too large; maximum offset is 100000' using errcode='22023'; end if;
  if p_source_product_id is null then raise exception 'Source product ID is required' using errcode='22023'; end if;
  select * into v_source from public.products pr where pr.id=p_source_product_id;
  if not found or cardinality(v_source.active_ingredient_ids)=0 or v_source.strength is null then return; end if;
  if public.is_approved_pharmacist() then
    select p.area_id into v_area from public.profiles p where p.id=(select auth.uid()) and p.role='pharmacist' and p.account_status='approved';
    select g.city_id,g.governorate_id into v_city,v_gov from public.medsupply_geo_area_path(v_area) g where g.is_usable;
  end if;
  v_limit:=least(greatest(coalesce(p_limit,25),1),100); v_offset:=greatest(coalesce(p_offset,0),0);
  return query
  with candidates as (
    select pr.* from public.products pr where pr.id<>v_source.id and cardinality(pr.active_ingredient_ids)>0
      and pr.active_ingredient_ids@>v_source.active_ingredient_ids and v_source.active_ingredient_ids@>pr.active_ingredient_ids
      and pr.strength is not null and public.medsupply_canon(coalesce(pr.strength,''))=public.medsupply_canon(coalesce(v_source.strength,''))
      and (nullif(public.medsupply_canon(coalesce(pr.dosage,'')), '') is null or nullif(public.medsupply_canon(coalesce(v_source.dosage,'')), '') is null or public.medsupply_canon(pr.dosage)=public.medsupply_canon(v_source.dosage))
  ), offer_data as (
    select pr.id product_id,count(pv.id) offer_count,
      coalesce(jsonb_agg(jsonb_build_object('provider_id',pv.id,'provider_name',pv.name,'provider_type',pv.provider_type,'consumer_price',o.consumer_price,'discount_percentage',o.discount_percentage,'pharmacist_price',o.pharmacist_price,'stock_quantity',o.stock_quantity,'is_available',o.is_available) order by pv.name,pv.id) filter(where pv.id is not null),'[]'::jsonb) offers
    from candidates pr left join public.product_offers o on o.product_id=pr.id and o.is_available and (o.stock_quantity is null or o.stock_quantity>0)
    left join public.providers pv on pv.id=o.provider_id and pv.status='active' and pv.deleted_at is null
      and (public.is_admin() or exists(select 1 from public.provider_delivery_areas d where d.provider_id=pv.id and (d.area_id=v_area or (d.area_id is null and d.city_id=v_city) or (d.city_id is null and d.governorate_id=v_gov))))
    group by pr.id
  )
  select 1,pr.id,pr.name,pr.arabic_name,pr.description,pr.dosage,pr.strength,pr.package_size,pr.barcode,pr.uses,pr.certification,pr.category,pr.active_ingredient_ids,
    coalesce(
      (
        select array_agg(ai.name order by ai.name)
        from unnest(pr.active_ingredient_ids) ingredient_id(id)
        join public.active_ingredients ai on ai.id = ingredient_id.id
      ),
      array[]::text[]
    ),coalesce(od.offer_count,0),coalesce(od.offers,'[]'::jsonb)
  from candidates pr left join offer_data od on od.product_id=pr.id order by pr.name,pr.strength,pr.package_size,pr.id limit v_limit offset v_offset;
end;
$$;

create or replace function public.list_product_categories()
returns table(category text)
language plpgsql stable security definer set search_path=''
as $$
declare v_area text; v_city text; v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then raise exception 'Approved Pharmacist or Admin access required' using errcode='42501'; end if;
  if public.is_approved_pharmacist() then
    select p.area_id into v_area from public.profiles p where p.id=(select auth.uid()) and p.role='pharmacist' and p.account_status='approved';
    select g.city_id,g.governorate_id into v_city,v_gov from public.medsupply_geo_area_path(v_area) g where g.is_usable;
  end if;
  return query
  with eligible as (
    select public.medsupply_canon(pr.category) canonical_category,min(pr.category) category,count(*) eligible_offer_count
    from public.product_offers o join public.products pr on pr.id=o.product_id join public.providers pv on pv.id=o.provider_id
    where pr.category is not null and btrim(pr.category)<>'' and o.is_available and (o.stock_quantity is null or o.stock_quantity>0)
      and pv.status='active' and pv.deleted_at is null
      and (public.is_admin() or exists(select 1 from public.provider_delivery_areas d where d.provider_id=pv.id and (d.area_id=v_area or (d.area_id is null and d.city_id=v_city) or (d.city_id is null and d.governorate_id=v_gov))))
    group by public.medsupply_canon(pr.category) having public.medsupply_canon(pr.category)<>''
  ) select e.category from eligible e order by e.eligible_offer_count desc,e.canonical_category,e.category;
end;
$$;

create or replace function public.list_category_eligible_offers(p_category text,p_limit integer default 25,p_offset integer default 0)
returns table(provider_id uuid,provider_name text,provider_type public.provider_type,product_id uuid,product_name text,arabic_name text,strength text,dosage text,package_size text,barcode text,description text,uses text,certification text,category text,active_ingredient_ids uuid[],active_ingredient_names text[],consumer_price numeric,discount_percentage numeric,pharmacist_price numeric,stock_quantity integer,is_available boolean)
language plpgsql stable security definer set search_path=''
as $$
declare v_category text; v_limit integer; v_offset integer; v_area text; v_city text; v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then raise exception 'Approved Pharmacist or Admin access required' using errcode='42501'; end if;
  if p_offset is not null and p_offset>100000 then raise exception 'Offset is too large; maximum offset is 100000' using errcode='22023'; end if;
  if p_category is null or btrim(p_category)='' then raise exception 'Category is required' using errcode='22023'; end if;
  if length(p_category)>100 then raise exception 'Category is too long' using errcode='22023'; end if;
  v_category:=public.medsupply_canon(p_category); v_limit:=least(greatest(coalesce(p_limit,25),1),100); v_offset:=greatest(coalesce(p_offset,0),0);
  if public.is_approved_pharmacist() then
    select p.area_id into v_area from public.profiles p where p.id=(select auth.uid()) and p.role='pharmacist' and p.account_status='approved';
    select g.city_id,g.governorate_id into v_city,v_gov from public.medsupply_geo_area_path(v_area) g where g.is_usable;
  end if;
  return query
  select o.provider_id,pv.name,pv.provider_type,o.product_id,pr.name,pr.arabic_name,pr.strength,pr.dosage,pr.package_size,pr.barcode,pr.description,pr.uses,pr.certification,pr.category,pr.active_ingredient_ids,
    coalesce((select array_agg(ai.name order by ai.name) from unnest(pr.active_ingredient_ids) ingredient_id(id) join public.active_ingredients ai on ai.id=ingredient_id.id),array[]::text[]),
    o.consumer_price,o.discount_percentage,o.pharmacist_price,o.stock_quantity,o.is_available
  from public.product_offers o join public.providers pv on pv.id=o.provider_id join public.products pr on pr.id=o.product_id
  where public.medsupply_canon(coalesce(pr.category,''))=v_category and o.is_available and (o.stock_quantity is null or o.stock_quantity>0)
    and pv.status='active' and pv.deleted_at is null
    and (public.is_admin() or exists(select 1 from public.provider_delivery_areas d where d.provider_id=pv.id and (d.area_id=v_area or (d.area_id is null and d.city_id=v_city) or (d.city_id is null and d.governorate_id=v_gov))))
  order by pr.name,pr.strength,pv.name,pv.id,o.provider_id,o.product_id limit v_limit offset v_offset;
end;
$$;

-- Checkout stock validation and decrement for finite stock only.
create or replace function public.create_order(p_request_key uuid, p_items jsonb, p_notes text default null)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.profiles%rowtype;
  v_order public.orders%rowtype;
  v_elem jsonb;
  v_norm jsonb := '[]'::jsonb;
  v_lines jsonb;
  v_pids uuid[];
  v_found integer;
  v_notes text;
  v_city text;
  v_gov text;
  v_name text;
  v_subtotal numeric;
  v_min numeric;
  v_sum numeric;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_request_key is null then raise exception 'A request key is required' using errcode = '22023'; end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.role <> 'pharmacist' then raise exception 'Pharmacist access required' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'p_items must be a JSON array with 1 to 100 items' using errcode = '22023';
  end if;
  for v_elem in select value from jsonb_array_elements(p_items) loop
    perform public.medsupply_jsonb_check_keys(v_elem, array['provider_id', 'product_id', 'quantity']);
    v_norm := v_norm || jsonb_build_array(jsonb_build_object(
      'provider_id', public.medsupply_jsonb_uuid(v_elem, 'provider_id'),
      'product_id', public.medsupply_jsonb_uuid(v_elem, 'product_id'),
      'quantity', public.medsupply_jsonb_integer(v_elem, 'quantity', 1, 100000)));
  end loop;
  select jsonb_agg(jsonb_build_object('provider_id', m.provider_id, 'product_id', m.product_id, 'quantity', m.quantity) order by m.provider_id, m.product_id)
    into v_lines
  from (select (e.value ->> 'provider_id')::uuid provider_id, (e.value ->> 'product_id')::uuid product_id,
               sum((e.value ->> 'quantity')::integer) quantity
        from jsonb_array_elements(v_norm) e group by 1, 2) m;
  if exists (select 1 from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity bigint) where l.quantity > 100000) then
    raise exception 'Requested quantity is too large' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('medsupply.create_order:' || v_uid::text || ':' || p_request_key::text, 0));
  select * into v_order from public.orders where pharmacist_id = v_uid and request_key = p_request_key;
  if found then
    if exists (
      select 1 from (select oi.provider_id, oi.product_id, oi.quantity from public.order_items oi where oi.order_id = v_order.id) i
      full join jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
        on l.provider_id = i.provider_id and l.product_id = i.product_id
      where i.quantity is distinct from l.quantity
    ) then raise exception 'This request key was already used for a different order' using errcode = '22023'; end if;
    return v_order;
  end if;
  if v_profile.account_status <> 'approved' then raise exception 'Only approved Pharmacists can place orders' using errcode = '42501'; end if;
  select g.city_id, g.governorate_id into v_city, v_gov
  from public.medsupply_geo_area_path(v_profile.area_id) g where g.is_usable;
  if not found then raise exception 'Your delivery area is not valid' using errcode = '55000'; end if;
  v_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if length(v_notes) > 2000 then raise exception 'Order notes are too long' using errcode = '22023'; end if;
  v_pids := array(select distinct l.provider_id from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer) order by 1);
  with locked as (select pv.id from public.providers pv where pv.id = any(v_pids) order by pv.id for share)
  select count(*) into v_found from locked;
  if v_found <> cardinality(v_pids) then raise exception 'A requested provider does not exist' using errcode = 'P0002'; end if;
  select pv.name into v_name from public.providers pv
  where pv.id = any(v_pids) and (pv.status <> 'active' or pv.deleted_at is not null) limit 1;
  if found then raise exception 'Provider "%" is not available', v_name using errcode = '55000'; end if;
  select pv.name into v_name from public.providers pv
  where pv.id = any(v_pids) and not exists (
    select 1 from public.provider_delivery_areas d
    where d.provider_id = pv.id and (d.area_id = v_profile.area_id or (d.area_id is null and d.city_id = v_city) or (d.city_id is null and d.governorate_id = v_gov))) limit 1;
  if found then raise exception 'Provider "%" does not deliver to your area', v_name using errcode = '55000'; end if;
  with locked as (
    select o.provider_id from public.product_offers o
    join jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
      on l.provider_id = o.provider_id and l.product_id = o.product_id
    order by o.provider_id, o.product_id for update of o
  ) select count(*) into v_found from locked;
  if v_found <> jsonb_array_length(v_lines) then raise exception 'A requested offer does not exist' using errcode = 'P0002'; end if;
  select pr.name into v_name from public.product_offers o
  join jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer) on l.provider_id = o.provider_id and l.product_id = o.product_id
  join public.products pr on pr.id = o.product_id where not o.is_available limit 1;
  if found then raise exception 'The offer for "%" is not available', v_name using errcode = '55000'; end if;
  select pr.name into v_name from public.product_offers o
  join jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer) on l.provider_id = o.provider_id and l.product_id = o.product_id
  join public.products pr on pr.id = o.product_id
  where o.stock_quantity is not null and o.stock_quantity < l.quantity limit 1;
  if found then raise exception 'Insufficient stock for "%"', v_name using errcode = '55000'; end if;
  select pv.name, sum(l.quantity * o.pharmacist_price), pv.minimum_order_value into v_name, v_sum, v_min
  from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id
  join public.providers pv on pv.id = o.provider_id
  group by pv.id, pv.name, pv.minimum_order_value
  having sum(l.quantity * o.pharmacist_price) < pv.minimum_order_value limit 1;
  if found then raise exception 'Order from "%" is %, below its minimum order value of %', v_name, v_sum, v_min using errcode = '55000'; end if;
  select sum(l.quantity * o.pharmacist_price) into v_subtotal
  from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id;
  insert into public.orders (pharmacist_id, request_key, subtotal, total, notes)
  values (v_uid, p_request_key, v_subtotal, v_subtotal, v_notes) returning * into v_order;
  update public.product_offers o
  set stock_quantity = o.stock_quantity - l.quantity
  from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
  where o.provider_id = l.provider_id and o.product_id = l.product_id and o.stock_quantity is not null;
  insert into public.order_items (
    order_id, provider_id, product_id, quantity,
    product_name_snapshot, provider_name_snapshot, strength_snapshot, dosage_snapshot, package_size_snapshot,
    consumer_price_snapshot, discount_percentage_snapshot, pharmacist_price_snapshot, line_total)
  select v_order.id, o.provider_id, o.product_id, l.quantity,
         pr.name, pv.name, pr.strength, pr.dosage, pr.package_size,
         o.consumer_price, o.discount_percentage, o.pharmacist_price, l.quantity * o.pharmacist_price
  from jsonb_to_recordset(v_lines) l(provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id
  join public.products pr on pr.id = o.product_id join public.providers pv on pv.id = o.provider_id;
  return v_order;
end;
$$;

-- Restore finite stock exactly once; unlimited stock remains unchanged.
create or replace function public.medsupply_release_order(
  p_order_id uuid,
  p_new_status public.order_status,
  p_admin uuid,
  p_owner uuid,
  p_reason text
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_items integer;
  v_finite_items integer;
  v_restored integer;
begin
  if p_new_status not in ('rejected', 'cancelled') then raise exception 'Invalid release status' using errcode = '22023'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or (p_owner is not null and v_order.pharmacist_id <> p_owner) then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if v_order.status <> 'pending' then
    raise exception 'Only pending orders can be % (current status: %)', case p_new_status when 'rejected' then 'rejected' else 'cancelled' end, v_order.status using errcode = '55000';
  end if;
  if v_order.stock_deducted_at is null or v_order.stock_restored_at is not null then raise exception 'Stock for this order is not in a restorable state' using errcode = '55000'; end if;
  select count(*) into v_items from public.order_items where order_id = p_order_id;
  perform 1
  from public.product_offers o
  join public.order_items i on i.provider_id = o.provider_id and i.product_id = o.product_id
  where i.order_id = p_order_id
  order by o.provider_id, o.product_id for update of o;
  select count(*) into v_finite_items
  from public.order_items i
  join public.product_offers o on o.provider_id = i.provider_id and o.product_id = i.product_id
  where i.order_id = p_order_id and o.stock_quantity is not null;
  update public.product_offers o
  set stock_quantity = o.stock_quantity + i.quantity
  from public.order_items i
  where i.order_id = p_order_id and o.provider_id = i.provider_id and o.product_id = i.product_id
    and o.stock_quantity is not null;
  get diagnostics v_restored = row_count;
  if v_restored <> v_finite_items then raise exception 'Stock restoration did not match the finite-stock order items' using errcode = 'XX000'; end if;
  if p_new_status = 'rejected' then
    update public.orders set status = 'rejected', rejected_at = now(), rejected_by_admin_id = p_admin,
      rejection_reason = btrim(p_reason), stock_restored_at = now()
    where id = p_order_id returning * into v_order;
  else
    update public.orders set status = 'cancelled', cancelled_at = now(), stock_restored_at = now()
    where id = p_order_id returning * into v_order;
  end if;
  return v_order;
end;
$$;

commit;
