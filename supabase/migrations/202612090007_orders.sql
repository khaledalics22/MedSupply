-- Migration 7 of 8: orders, order items, immutability, order RPCs, and Admin order views.

begin;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  pharmacist_id uuid not null references public.profiles (id) on delete restrict on update restrict,
  request_key uuid not null,
  status public.order_status not null default 'pending',
  subtotal numeric(12, 2) not null,
  total numeric(12, 2) not null,
  notes text,
  rejection_reason text,
  stock_deducted_at timestamptz not null default now(),
  stock_restored_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by_admin_id uuid references public.profiles (id) on delete restrict on update restrict,
  rejected_at timestamptz,
  rejected_by_admin_id uuid references public.profiles (id) on delete restrict on update restrict,
  cancelled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint orders_request_key_unique unique (pharmacist_id, request_key),
  constraint orders_subtotal_nonnegative check (subtotal >= 0),
  constraint orders_total_equals_subtotal check (total = subtotal),
  constraint orders_notes_length check (notes is null or (btrim(notes) <> '' and length(notes) <= 2000)),
  constraint orders_status_metadata check (
    case status
      when 'pending' then
        confirmed_at is null and confirmed_by_admin_id is null
        and rejected_at is null and rejected_by_admin_id is null and rejection_reason is null
        and cancelled_at is null and completed_at is null and stock_restored_at is null
      when 'confirmed' then
        confirmed_at is not null and confirmed_by_admin_id is not null
        and rejected_at is null and rejected_by_admin_id is null and rejection_reason is null
        and cancelled_at is null and completed_at is null and stock_restored_at is null
      when 'completed' then
        confirmed_at is not null and confirmed_by_admin_id is not null and completed_at is not null
        and rejected_at is null and rejected_by_admin_id is null and rejection_reason is null
        and cancelled_at is null and stock_restored_at is null
      when 'rejected' then
        rejected_at is not null and rejected_by_admin_id is not null
        and rejection_reason is not null and btrim(rejection_reason) <> ''
        and stock_restored_at is not null
        and confirmed_at is null and confirmed_by_admin_id is null
        and cancelled_at is null and completed_at is null
      when 'cancelled' then
        cancelled_at is not null and stock_restored_at is not null
        and confirmed_at is null and confirmed_by_admin_id is null
        and rejected_at is null and rejected_by_admin_id is null and rejection_reason is null
        and completed_at is null
    end
  )
);

create index orders_pharmacist_created_idx on public.orders (pharmacist_id, created_at desc);
create index orders_status_created_idx on public.orders (status, created_at desc);
create index orders_confirmed_by_idx on public.orders (confirmed_by_admin_id);
create index orders_rejected_by_idx on public.orders (rejected_by_admin_id);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete restrict on update restrict,
  provider_id uuid not null,
  product_id uuid not null,
  quantity integer not null,
  product_name_snapshot text not null,
  provider_name_snapshot text not null,
  strength_snapshot text,
  dosage_snapshot text,
  package_size_snapshot text,
  consumer_price_snapshot numeric(12, 2) not null,
  discount_percentage_snapshot numeric(5, 2) not null,
  pharmacist_price_snapshot numeric(12, 2) not null,
  line_total numeric(12, 2) not null,
  created_at timestamptz not null default now(),

  constraint order_items_pkey primary key (order_id, provider_id, product_id),
  constraint order_items_offer_fkey foreign key (provider_id, product_id)
    references public.product_offers (provider_id, product_id) on delete restrict on update restrict,
  constraint order_items_quantity_positive check (quantity > 0),
  constraint order_items_names_nonblank check (btrim(product_name_snapshot) <> '' and btrim(provider_name_snapshot) <> ''),
  constraint order_items_consumer_price_nonnegative check (consumer_price_snapshot >= 0),
  constraint order_items_discount_range check (discount_percentage_snapshot >= 0 and discount_percentage_snapshot <= 100),
  constraint order_items_pharmacist_price_matches check (
    pharmacist_price_snapshot = round(consumer_price_snapshot * (100 - discount_percentage_snapshot) / 100, 2)
  ),
  constraint order_items_line_total_matches check (line_total = quantity * pharmacist_price_snapshot)
);

create index order_items_offer_idx on public.order_items (provider_id, product_id);

-- Immutability and lifecycle guards

create function public.medsupply_orders_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair text;
  v_keys text[];
begin
  if new.status = old.status then
    if (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
      raise exception 'Orders are immutable except for permitted status transitions' using errcode = '42501';
    end if;
    return new;
  end if;

  v_pair := old.status::text || '>' || new.status::text;
  v_keys := case v_pair
    when 'pending>confirmed' then array['status', 'confirmed_at', 'confirmed_by_admin_id', 'updated_at']
    when 'pending>rejected' then array['status', 'rejected_at', 'rejected_by_admin_id', 'rejection_reason', 'stock_restored_at', 'updated_at']
    when 'pending>cancelled' then array['status', 'cancelled_at', 'stock_restored_at', 'updated_at']
    when 'confirmed>completed' then array['status', 'completed_at', 'updated_at']
  end;

  if v_keys is null then
    raise exception 'Order status transition % is not allowed', replace(v_pair, '>', ' -> ') using errcode = '42501';
  end if;
  if (to_jsonb(new) - v_keys) is distinct from (to_jsonb(old) - v_keys) then
    raise exception 'Orders are immutable except for permitted status transitions' using errcode = '42501';
  end if;

  if new.confirmed_by_admin_id is not null and new.confirmed_by_admin_id is distinct from old.confirmed_by_admin_id
     and not exists (select 1 from public.profiles p where p.id = new.confirmed_by_admin_id and p.role = 'admin') then
    raise exception 'confirmed_by_admin_id must reference an Admin profile' using errcode = '23514';
  end if;
  if new.rejected_by_admin_id is not null
     and not exists (select 1 from public.profiles p where p.id = new.rejected_by_admin_id and p.role = 'admin') then
    raise exception 'rejected_by_admin_id must reference an Admin profile' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger orders_guard
  before update on public.orders
  for each row execute function public.medsupply_orders_guard();
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.medsupply_set_updated_at();
create trigger orders_no_delete
  before delete on public.orders
  for each row execute function public.medsupply_reject_mutation();
create trigger orders_no_truncate
  before truncate on public.orders
  for each statement execute function public.medsupply_reject_mutation();

create trigger order_items_no_update
  before update on public.order_items
  for each row execute function public.medsupply_reject_mutation();
create trigger order_items_no_delete
  before delete on public.order_items
  for each row execute function public.medsupply_reject_mutation();
create trigger order_items_no_truncate
  before truncate on public.order_items
  for each statement execute function public.medsupply_reject_mutation();

-- Checked at commit so the order and its items can be inserted in either order.
create function public.medsupply_check_order_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_subtotal numeric;
  v_sum numeric;
  v_count integer;
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  else
    v_order_id := new.order_id;
  end if;

  select o.subtotal into v_subtotal from public.orders o where o.id = v_order_id;
  select coalesce(sum(i.line_total), 0), count(*) into v_sum, v_count
  from public.order_items i where i.order_id = v_order_id;

  if v_count = 0 then
    raise exception 'Order % has no items', v_order_id using errcode = '23514';
  end if;
  if v_subtotal is distinct from v_sum then
    raise exception 'Order % subtotal (%) does not equal the sum of its items (%)', v_order_id, v_subtotal, v_sum
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create constraint trigger orders_check_totals
  after insert on public.orders
  deferrable initially deferred
  for each row execute function public.medsupply_check_order_totals();

create constraint trigger order_items_check_totals
  after insert on public.order_items
  deferrable initially deferred
  for each row execute function public.medsupply_check_order_totals();

-- Order creation (atomic, idempotent per Pharmacist and request key)

create function public.create_order(p_request_key uuid, p_items jsonb, p_notes text default null)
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
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'A request key is required' using errcode = '22023';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.role <> 'pharmacist' then
    raise exception 'Pharmacist access required' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'p_items must be a JSON array with 1 to 100 items' using errcode = '22023';
  end if;

  for v_elem in select value from jsonb_array_elements(p_items) loop
    perform public.medsupply_jsonb_check_keys(v_elem, array['provider_id', 'product_id', 'quantity']);
    v_norm := v_norm || jsonb_build_array(jsonb_build_object(
      'provider_id', public.medsupply_jsonb_uuid(v_elem, 'provider_id'),
      'product_id', public.medsupply_jsonb_uuid(v_elem, 'product_id'),
      'quantity', public.medsupply_jsonb_integer(v_elem, 'quantity', 1, 100000)
    ));
  end loop;

  -- Duplicate provider/product lines are merged.
  select jsonb_agg(
           jsonb_build_object('provider_id', m.provider_id, 'product_id', m.product_id, 'quantity', m.quantity)
           order by m.provider_id, m.product_id
         )
  into v_lines
  from (
    select (e.value ->> 'provider_id')::uuid as provider_id,
           (e.value ->> 'product_id')::uuid as product_id,
           sum((e.value ->> 'quantity')::integer) as quantity
    from jsonb_array_elements(v_norm) e
    group by 1, 2
  ) m;

  if exists (
    select 1 from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity bigint)
    where l.quantity > 100000
  ) then
    raise exception 'Requested quantity is too large' using errcode = '22023';
  end if;

  -- Retries with the same key return the existing order and never touch stock again.
  perform pg_advisory_xact_lock(hashtextextended('medsupply.create_order:' || v_uid::text || ':' || p_request_key::text, 0));

  select * into v_order from public.orders where pharmacist_id = v_uid and request_key = p_request_key;
  if found then
    if exists (
      select 1
      from (
        select oi.provider_id, oi.product_id, oi.quantity
        from public.order_items oi where oi.order_id = v_order.id
      ) i
      full join jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
        on l.provider_id = i.provider_id and l.product_id = i.product_id
      where i.quantity is distinct from l.quantity
    ) then
      raise exception 'This request key was already used for a different order' using errcode = '22023';
    end if;
    return v_order;
  end if;

  if v_profile.account_status <> 'approved' then
    raise exception 'Only approved Pharmacists can place orders' using errcode = '42501';
  end if;

  select g.city_id, g.governorate_id into v_city, v_gov
  from public.medsupply_geo_area_path(v_profile.area_id) g
  where g.is_usable;
  if not found then
    raise exception 'Your delivery area is not valid' using errcode = '55000';
  end if;

  v_notes := nullif(btrim(coalesce(p_notes, '')), '');
  if length(v_notes) > 2000 then
    raise exception 'Order notes are too long' using errcode = '22023';
  end if;

  -- Lock order: providers (shared, by id), then offers (exclusive, by provider and product).
  v_pids := array(
    select distinct l.provider_id
    from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
    order by 1
  );

  with locked as (
    select pv.id from public.providers pv where pv.id = any (v_pids) order by pv.id for share
  )
  select count(*) into v_found from locked;
  if v_found <> cardinality(v_pids) then
    raise exception 'A requested provider does not exist' using errcode = 'P0002';
  end if;

  select pv.name into v_name
  from public.providers pv
  where pv.id = any (v_pids) and (pv.status <> 'active' or pv.deleted_at is not null)
  limit 1;
  if found then
    raise exception 'Provider "%" is not available', v_name using errcode = '55000';
  end if;

  select pv.name into v_name
  from public.providers pv
  where pv.id = any (v_pids)
    and not exists (
      select 1 from public.provider_delivery_areas d
      where d.provider_id = pv.id
        and (
          d.area_id = v_profile.area_id
          or (d.area_id is null and d.city_id = v_city)
          or (d.city_id is null and d.governorate_id = v_gov)
        )
    )
  limit 1;
  if found then
    raise exception 'Provider "%" does not deliver to your area', v_name using errcode = '55000';
  end if;

  with locked as (
    select o.provider_id
    from public.product_offers o
    join jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
      on l.provider_id = o.provider_id and l.product_id = o.product_id
    order by o.provider_id, o.product_id
    for update of o
  )
  select count(*) into v_found from locked;
  if v_found <> jsonb_array_length(v_lines) then
    raise exception 'A requested offer does not exist' using errcode = 'P0002';
  end if;

  select pr.name into v_name
  from public.product_offers o
  join jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
    on l.provider_id = o.provider_id and l.product_id = o.product_id
  join public.products pr on pr.id = o.product_id
  where not o.is_available
  limit 1;
  if found then
    raise exception 'The offer for "%" is not available', v_name using errcode = '55000';
  end if;

  select pr.name into v_name
  from public.product_offers o
  join jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
    on l.provider_id = o.provider_id and l.product_id = o.product_id
  join public.products pr on pr.id = o.product_id
  where o.stock_quantity < l.quantity
  limit 1;
  if found then
    raise exception 'Insufficient stock for "%"', v_name using errcode = '55000';
  end if;

  -- Minimum order value applies per provider, at pharmacist prices; zero means no minimum.
  select pv.name, sum(l.quantity * o.pharmacist_price), pv.minimum_order_value into v_name, v_sum, v_min
  from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id
  join public.providers pv on pv.id = o.provider_id
  group by pv.id, pv.name, pv.minimum_order_value
  having sum(l.quantity * o.pharmacist_price) < pv.minimum_order_value
  limit 1;
  if found then
    raise exception 'Order from "%" is %, below its minimum order value of %', v_name, v_sum, v_min
      using errcode = '55000';
  end if;

  select sum(l.quantity * o.pharmacist_price) into v_subtotal
  from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id;

  insert into public.orders (pharmacist_id, request_key, subtotal, total, notes)
  values (v_uid, p_request_key, v_subtotal, v_subtotal, v_notes)
  returning * into v_order;

  update public.product_offers o
  set stock_quantity = o.stock_quantity - l.quantity
  from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
  where o.provider_id = l.provider_id and o.product_id = l.product_id;

  insert into public.order_items (
    order_id, provider_id, product_id, quantity,
    product_name_snapshot, provider_name_snapshot, strength_snapshot, dosage_snapshot, package_size_snapshot,
    consumer_price_snapshot, discount_percentage_snapshot, pharmacist_price_snapshot, line_total
  )
  select v_order.id, o.provider_id, o.product_id, l.quantity,
         pr.name, pv.name, pr.strength, pr.dosage, pr.package_size,
         o.consumer_price, o.discount_percentage, o.pharmacist_price, l.quantity * o.pharmacist_price
  from jsonb_to_recordset(v_lines) as l (provider_id uuid, product_id uuid, quantity integer)
  join public.product_offers o on o.provider_id = l.provider_id and o.product_id = l.product_id
  join public.products pr on pr.id = o.product_id
  join public.providers pv on pv.id = o.provider_id;

  return v_order;
end;
$$;

-- Status transitions

create function public.confirm_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_order public.orders%rowtype;
  v_pids uuid[];
  v_found integer;
  v_name text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'Only pending orders can be confirmed (current status: %)', v_order.status using errcode = '55000';
  end if;

  v_pids := array(select distinct i.provider_id from public.order_items i where i.order_id = p_order_id order by 1);

  with locked as (
    select pv.id from public.providers pv where pv.id = any (v_pids) order by pv.id for share
  )
  select count(*) into v_found from locked;
  if v_found <> cardinality(v_pids) then
    raise exception 'A provider of this order no longer exists' using errcode = '55000';
  end if;

  select pv.name into v_name
  from public.providers pv
  where pv.id = any (v_pids) and (pv.status <> 'active' or pv.deleted_at is not null)
  limit 1;
  if found then
    raise exception 'Provider "%" is inactive or deleted; the order cannot be confirmed', v_name using errcode = '55000';
  end if;

  update public.orders
  set status = 'confirmed', confirmed_at = now(), confirmed_by_admin_id = v_admin
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

create function public.complete_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform public.medsupply_require_admin();

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'confirmed' then
    raise exception 'Only confirmed orders can be completed (current status: %)', v_order.status using errcode = '55000';
  end if;

  update public.orders set status = 'completed', completed_at = now()
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

-- Shared by rejection and cancellation: the only code path that restores stock.
-- Exactly-once: the order row is locked, must be pending, and stock_restored_at must be null.
create function public.medsupply_release_order(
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
  v_restored integer;
begin
  if p_new_status not in ('rejected', 'cancelled') then
    raise exception 'Invalid release status' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or (p_owner is not null and v_order.pharmacist_id <> p_owner) then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'Only pending orders can be % (current status: %)',
      case p_new_status when 'rejected' then 'rejected' else 'cancelled' end, v_order.status
      using errcode = '55000';
  end if;
  if v_order.stock_deducted_at is null or v_order.stock_restored_at is not null then
    raise exception 'Stock for this order is not in a restorable state' using errcode = '55000';
  end if;

  select count(*) into v_items from public.order_items where order_id = p_order_id;

  perform 1
  from public.product_offers o
  join public.order_items i on i.provider_id = o.provider_id and i.product_id = o.product_id
  where i.order_id = p_order_id
  order by o.provider_id, o.product_id
  for update of o;

  update public.product_offers o
  set stock_quantity = o.stock_quantity + i.quantity
  from public.order_items i
  where i.order_id = p_order_id and o.provider_id = i.provider_id and o.product_id = i.product_id;
  get diagnostics v_restored = row_count;
  if v_restored <> v_items then
    raise exception 'Stock restoration did not match the order items' using errcode = 'XX000';
  end if;

  if p_new_status = 'rejected' then
    update public.orders
    set status = 'rejected', rejected_at = now(), rejected_by_admin_id = p_admin,
        rejection_reason = btrim(p_reason), stock_restored_at = now()
    where id = p_order_id returning * into v_order;
  else
    update public.orders
    set status = 'cancelled', cancelled_at = now(), stock_restored_at = now()
    where id = p_order_id returning * into v_order;
  end if;
  return v_order;
end;
$$;

create function public.reject_order(p_order_id uuid, p_reason text)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A rejection reason is required' using errcode = '22023';
  end if;
  if length(p_reason) > 2000 then
    raise exception 'The rejection reason is too long' using errcode = '22023';
  end if;
  return public.medsupply_release_order(p_order_id, 'rejected', v_admin, null, p_reason);
end;
$$;

-- Owning Pharmacists may cancel their pending orders regardless of later account status.
create function public.cancel_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'pharmacist'
  ) then
    raise exception 'Pharmacist access required' using errcode = '42501';
  end if;
  return public.medsupply_release_order(p_order_id, 'cancelled', null, v_uid, null);
end;
$$;

-- Admin views: two groupings of the same orders and items; no copies are created.

create function public.admin_list_orders_by_provider(
  p_provider_id uuid default null,
  p_status public.order_status default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  provider_id uuid,
  provider_name text,
  order_id uuid,
  pharmacist_id uuid,
  pharmacist_name text,
  pharmacy_name text,
  order_status public.order_status,
  ordered_at timestamptz,
  provider_subtotal numeric,
  item_count integer,
  order_subtotal numeric,
  order_total numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.medsupply_require_admin();

  return query
  select i.provider_id, max(i.provider_name_snapshot), o.id, o.pharmacist_id, pf.full_name, pf.pharmacy_name,
         o.status, o.created_at, sum(i.line_total), count(*)::integer, o.subtotal, o.total
  from public.order_items i
  join public.orders o on o.id = i.order_id
  join public.profiles pf on pf.id = o.pharmacist_id
  where (p_provider_id is null or i.provider_id = p_provider_id)
    and (p_status is null or o.status = p_status)
  group by i.provider_id, o.id, pf.id
  order by o.created_at desc, o.id, i.provider_id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function public.admin_list_orders_by_pharmacist(
  p_pharmacist_id uuid default null,
  p_status public.order_status default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  pharmacist_id uuid,
  pharmacist_name text,
  pharmacy_name text,
  order_id uuid,
  order_status public.order_status,
  ordered_at timestamptz,
  subtotal numeric,
  total numeric,
  notes text,
  rejection_reason text,
  provider_count integer,
  item_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.medsupply_require_admin();

  return query
  select o.pharmacist_id, pf.full_name, pf.pharmacy_name, o.id, o.status, o.created_at,
         o.subtotal, o.total, o.notes, o.rejection_reason,
         count(distinct i.provider_id)::integer, count(*)::integer
  from public.orders o
  join public.profiles pf on pf.id = o.pharmacist_id
  join public.order_items i on i.order_id = o.id
  where (p_pharmacist_id is null or o.pharmacist_id = p_pharmacist_id)
    and (p_status is null or o.status = p_status)
  group by o.id, pf.id
  order by o.created_at desc, o.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- Privileges and RLS

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
revoke all on table public.orders, public.order_items from public, anon, authenticated;
grant select on table public.orders, public.order_items to authenticated;

create policy orders_select_own on public.orders
  for select to authenticated using (pharmacist_id = (select auth.uid()));

create policy orders_select_admin on public.orders
  for select to authenticated using (public.is_admin());

create policy order_items_select_own on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.pharmacist_id = (select auth.uid())));

create policy order_items_select_admin on public.order_items
  for select to authenticated using (public.is_admin());

revoke all on function
  public.medsupply_orders_guard(),
  public.medsupply_check_order_totals(),
  public.create_order(uuid, jsonb, text),
  public.confirm_order(uuid),
  public.complete_order(uuid),
  public.medsupply_release_order(uuid, public.order_status, uuid, uuid, text),
  public.reject_order(uuid, text),
  public.cancel_order(uuid),
  public.admin_list_orders_by_provider(uuid, public.order_status, integer, integer),
  public.admin_list_orders_by_pharmacist(uuid, public.order_status, integer, integer)
from public, anon, authenticated;

grant execute on function
  public.create_order(uuid, jsonb, text),
  public.confirm_order(uuid),
  public.complete_order(uuid),
  public.reject_order(uuid, text),
  public.cancel_order(uuid),
  public.admin_list_orders_by_provider(uuid, public.order_status, integer, integer),
  public.admin_list_orders_by_pharmacist(uuid, public.order_status, integer, integer)
to authenticated;

commit;
