-- Step 3.7.1: Admin notification database foundation.
-- Source work only: intentionally not applied to any database.

begin;

do $$
declare
  v_name text;
begin
  foreach v_name in array array[
    'admin_notification_events',
    'admin_notification_recipients',
    'admin_push_devices',
    'admin_notification_push_outbox',
    'admin_offer_stock_notification_state'
  ] loop
    if to_regclass('public.' || v_name) is not null then
      raise exception 'Notification preflight failed: public.% already exists', v_name;
    end if;
  end loop;

  foreach v_name in array array[
    'admin_notification_event_type',
    'admin_push_platform',
    'admin_push_delivery_status'
  ] loop
    if exists (
      select 1
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' and t.typname = v_name
    ) then
      raise exception 'Notification preflight failed: type public.% already exists', v_name;
    end if;
  end loop;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'user_role'
  ) then
    raise exception 'Notification preflight failed: required type public.user_role is missing';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception 'Notification preflight failed: required table public.profiles is missing';
  end if;
  if to_regclass('public.providers') is null then
    raise exception 'Notification preflight failed: required table public.providers is missing';
  end if;
  if to_regclass('public.products') is null then
    raise exception 'Notification preflight failed: required table public.products is missing';
  end if;
  if to_regclass('public.orders') is null then
    raise exception 'Notification preflight failed: required table public.orders is missing';
  end if;
  if to_regclass('public.product_offers') is null then
    raise exception 'Notification preflight failed: required table public.product_offers is missing';
  end if;
  if to_regprocedure('public.is_admin()') is null
     or pg_get_function_result(to_regprocedure('public.is_admin()')) <> 'boolean' then
    raise exception 'Notification preflight failed: required function public.is_admin() with boolean return is missing or has an unexpected signature';
  end if;
  if to_regprocedure('public.medsupply_require_admin()') is null
     or pg_get_function_result(to_regprocedure('public.medsupply_require_admin()')) <> 'uuid' then
    raise exception 'Notification preflight failed: required function public.medsupply_require_admin() with uuid return is missing or has an unexpected signature';
  end if;
end $$;

create type public.admin_notification_event_type as enum (
  'pharmacist_pending',
  'order_pending',
  'offer_low_stock',
  'offer_out_of_stock'
);

create type public.admin_push_platform as enum ('ios', 'android', 'web', 'other');
create type public.admin_push_delivery_status as enum (
  'pending', 'sending', 'delivered', 'failed'
);

create table public.admin_notification_events (
  id uuid primary key default gen_random_uuid(),
  event_type public.admin_notification_event_type not null,
  entity_type text not null,
  entity_id uuid not null,
  pharmacist_id uuid references public.profiles (id) on delete restrict on update restrict,
  order_id uuid references public.orders (id) on delete restrict on update restrict,
  provider_id uuid references public.providers (id) on delete restrict on update restrict,
  product_id uuid references public.products (id) on delete restrict on update restrict,
  payload jsonb not null default '{}'::jsonb,
  dedup_key text not null,
  created_at timestamptz not null default now(),

  constraint admin_notification_events_dedup_key_unique unique (dedup_key),
  constraint admin_notification_events_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint admin_notification_events_entity_type check (
    (event_type = 'pharmacist_pending' and entity_type = 'pharmacist')
    or (event_type = 'order_pending' and entity_type = 'order')
    or (event_type in ('offer_low_stock', 'offer_out_of_stock') and entity_type = 'offer')
  ),
  constraint admin_notification_events_references check (
    (event_type = 'pharmacist_pending' and pharmacist_id is not null and entity_id = pharmacist_id
      and order_id is null and provider_id is null and product_id is null)
    or (event_type = 'order_pending' and order_id is not null and entity_id = order_id
      and pharmacist_id is null and provider_id is null and product_id is null)
    or (event_type in ('offer_low_stock', 'offer_out_of_stock')
      and provider_id is not null and product_id is not null and entity_id = provider_id)
  )
);

create table public.admin_notification_recipients (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.admin_notification_events (id) on delete cascade on update restrict,
  recipient_id uuid not null references public.profiles (id) on delete cascade on update restrict,
  read_at timestamptz,
  created_at timestamptz not null default now(),

  constraint admin_notification_recipients_unique unique (event_id, recipient_id)
);

create index admin_notification_recipients_inbox_idx
  on public.admin_notification_recipients (recipient_id, created_at desc)
  where read_at is null;

create table public.admin_push_devices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles (id) on delete cascade on update restrict,
  push_token text not null,
  platform public.admin_push_platform not null default 'other',
  device_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,

  constraint admin_push_devices_push_token_unique unique (push_token),
  constraint admin_push_devices_push_token_nonblank check (btrim(push_token) <> '')
);

create index admin_push_devices_account_active_idx
  on public.admin_push_devices (account_id, is_active);

create table public.admin_notification_push_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.admin_notification_events (id) on delete cascade on update restrict,
  recipient_id uuid not null references public.profiles (id) on delete cascade on update restrict,
  device_id uuid not null references public.admin_push_devices (id) on delete cascade on update restrict,
  status public.admin_push_delivery_status not null default 'pending',
  attempt_count integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint admin_notification_push_outbox_unique unique (event_id, recipient_id, device_id),
  constraint admin_notification_push_outbox_attempt_nonnegative check (attempt_count >= 0),
  constraint admin_notification_push_outbox_status_times check (
    (status = 'pending' and delivered_at is null)
    or (status = 'sending' and delivered_at is null)
    or (status = 'delivered' and delivered_at is not null)
    or (status = 'failed' and delivered_at is null)
  )
);

create index admin_notification_push_outbox_pending_idx
  on public.admin_notification_push_outbox (next_attempt_at, created_at)
  where status in ('pending', 'failed');

create table public.admin_offer_stock_notification_state (
  provider_id uuid not null references public.providers (id) on delete cascade on update restrict,
  product_id uuid not null references public.products (id) on delete cascade on update restrict,
  stock_bucket text not null,
  generation bigint not null default 1,
  updated_at timestamptz not null default now(),

  constraint admin_offer_stock_notification_state_pkey primary key (provider_id, product_id),
  constraint admin_offer_stock_notification_state_bucket check (
    stock_bucket in ('unlimited', 'normal', 'low', 'out')
  ),
  constraint admin_offer_stock_notification_state_generation_positive check (generation > 0)
);

-- Internal event fan-out. This is server/trigger-only and never granted to client roles.
create function public.medsupply_create_admin_notification(
  p_event_type public.admin_notification_event_type,
  p_entity_type text,
  p_entity_id uuid,
  p_payload jsonb,
  p_dedup_key text,
  p_pharmacist_id uuid default null,
  p_order_id uuid default null,
  p_provider_id uuid default null,
  p_product_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_event_id uuid;
  v_admin_id uuid;
  v_device_id uuid;
begin
  insert into public.admin_notification_events (
    event_type, entity_type, entity_id, pharmacist_id, order_id,
    provider_id, product_id, payload, dedup_key
  ) values (
    p_event_type, p_entity_type, p_entity_id, p_pharmacist_id, p_order_id,
    p_provider_id, p_product_id, p_payload, p_dedup_key
  )
  on conflict (dedup_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id
    from public.admin_notification_events
    where dedup_key = p_dedup_key;
    return v_event_id;
  end if;

  for v_admin_id in
    select p.id from public.profiles p
    where p.role = 'admin'
  loop
    insert into public.admin_notification_recipients (event_id, recipient_id)
    values (v_event_id, v_admin_id)
    on conflict (event_id, recipient_id) do nothing;

    for v_device_id in
      select d.id from public.admin_push_devices d
      where d.account_id = v_admin_id and d.is_active
    loop
      insert into public.admin_notification_push_outbox (
        event_id, recipient_id, device_id, status, next_attempt_at
      ) values (
        v_event_id, v_admin_id, v_device_id, 'pending', now()
      )
      on conflict (event_id, recipient_id, device_id) do nothing;
    end loop;
  end loop;

  return v_event_id;
end;
$$;

-- Pharmacist registration: pending is created once by the Auth-user trigger.
create function public.medsupply_profile_notification_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     and new.role = 'pharmacist'
     and new.account_status = 'pending' then
    perform public.medsupply_create_admin_notification(
      'pharmacist_pending',
      'pharmacist',
      new.id,
      jsonb_build_object(
        'pharmacist_id', new.id,
        'full_name', new.full_name,
        'pharmacy_name', new.pharmacy_name
      ),
      'pharmacist_pending:' || new.id::text,
      p_pharmacist_id := new.id
    );
  end if;
  return new;
end;
$$;

create trigger profiles_admin_notification_trigger
  after insert on public.profiles
  for each row execute function public.medsupply_profile_notification_trigger();

create function public.medsupply_order_notification_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dedup_key text;
begin
  if new.status = 'pending'
     and (tg_op = 'INSERT' or old.status is distinct from 'pending') then
    v_dedup_key := case
      when tg_op = 'INSERT' then 'order_pending:' || new.id::text
      else 'order_pending:' || new.id::text || ':transition:' || gen_random_uuid()::text
    end;

    perform public.medsupply_create_admin_notification(
      'order_pending',
      'order',
      new.id,
      jsonb_build_object(
        'order_id', new.id,
        'pharmacist_id', new.pharmacist_id,
        'total', new.total
      ),
      v_dedup_key,
      p_order_id := new.id
    );
  end if;
  return new;
end;
$$;

create trigger orders_admin_notification_trigger
  after insert or update of status on public.orders
  for each row execute function public.medsupply_order_notification_trigger();

create function public.medsupply_stock_notification_bucket(p_stock integer)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_stock is null then 'unlimited'
    when p_stock = 0 then 'out'
    when p_stock between 1 and 5 then 'low'
    else 'normal'
  end
$$;

create function public.medsupply_offer_stock_notification_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_bucket text;
  v_new_bucket text;
  v_generation bigint;
  v_event_type public.admin_notification_event_type;
  v_dedup_key text;
begin
  v_new_bucket := public.medsupply_stock_notification_bucket(new.stock_quantity);

  if tg_op = 'INSERT' then
    insert into public.admin_offer_stock_notification_state as s (
      provider_id, product_id, stock_bucket, generation
    ) values (new.provider_id, new.product_id, v_new_bucket, 1)
    on conflict (provider_id, product_id) do update
      set stock_bucket = excluded.stock_bucket,
          generation = s.generation + 1,
          updated_at = now()
    returning generation into v_generation;
    v_old_bucket := 'unlimited';
  else
    v_old_bucket := public.medsupply_stock_notification_bucket(old.stock_quantity);
    if v_old_bucket = v_new_bucket then
      return new;
    end if;

    select s.generation into v_generation
    from public.admin_offer_stock_notification_state s
    where s.provider_id = new.provider_id and s.product_id = new.product_id
    for update;

    if not found then
      v_generation := 1;
    elsif v_old_bucket in ('normal', 'unlimited')
       or v_new_bucket in ('normal', 'unlimited')
       or (v_old_bucket = 'out' and v_new_bucket = 'low') then
      v_generation := v_generation + 1;
    end if;

    insert into public.admin_offer_stock_notification_state (
      provider_id, product_id, stock_bucket, generation
    ) values (new.provider_id, new.product_id, v_new_bucket, v_generation)
    on conflict (provider_id, product_id) do update
      set stock_bucket = excluded.stock_bucket,
          generation = excluded.generation,
          updated_at = now();
  end if;

  if v_new_bucket = 'low' then
    v_event_type := 'offer_low_stock';
  elsif v_new_bucket = 'out' then
    v_event_type := 'offer_out_of_stock';
  else
    return new;
  end if;

  v_dedup_key := v_event_type::text || ':' || new.provider_id::text || ':'
    || new.product_id::text || ':from:' || v_old_bucket || ':generation:' || v_generation::text;

  perform public.medsupply_create_admin_notification(
    v_event_type,
    'offer',
    new.provider_id,
    jsonb_build_object(
      'provider_id', new.provider_id,
      'product_id', new.product_id,
      'stock_quantity', new.stock_quantity,
      'is_available', new.is_available
    ),
    v_dedup_key,
    p_provider_id := new.provider_id,
    p_product_id := new.product_id
  );
  return new;
end;
$$;

create trigger product_offers_admin_notification_trigger
  after insert or update of stock_quantity on public.product_offers
  for each row execute function public.medsupply_offer_stock_notification_trigger();

-- Client-facing, self-scoped device registration and notification read RPCs.
create function public.register_admin_push_device(
  p_push_token text,
  p_platform public.admin_push_platform default 'other',
  p_device_name text default null
)
returns public.admin_push_devices
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.admin_push_devices%rowtype;
  v_token text := btrim(coalesce(p_push_token, ''));
  v_name text := nullif(btrim(coalesce(p_device_name, '')), '');
begin
  perform public.medsupply_require_admin();
  if v_uid is null or v_token = '' or length(v_token) > 1024 then
    raise exception 'A valid push token is required' using errcode = '22023';
  end if;

  insert into public.admin_push_devices (
    account_id, push_token, platform, device_name, is_active, last_seen_at
  ) values (
    v_uid, v_token, p_platform, v_name, true, now()
  )
  on conflict (push_token) do update
    set account_id = v_uid,
        platform = excluded.platform,
        device_name = excluded.device_name,
        is_active = true,
        last_seen_at = now(),
        updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create function public.deactivate_admin_push_device(p_device_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform public.medsupply_require_admin();
  update public.admin_push_devices d
  set is_active = false, updated_at = now()
  where d.id = p_device_id and d.account_id = v_uid;
  return found;
end;
$$;

create function public.list_admin_notifications(p_offset integer default 0, p_limit integer default 25)
returns table (
  notification_id uuid,
  event_id uuid,
  event_type public.admin_notification_event_type,
  entity_type text,
  entity_id uuid,
  payload jsonb,
  read_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform public.medsupply_require_admin();
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid notification pagination' using errcode = '22023';
  end if;

  return query
  select r.id, e.id, e.event_type, e.entity_type, e.entity_id,
         e.payload, r.read_at, r.created_at
  from public.admin_notification_recipients r
  join public.admin_notification_events e on e.id = r.event_id
  where r.recipient_id = v_uid
  order by r.created_at desc, r.id asc
  offset p_offset limit p_limit;
end;
$$;

create function public.mark_admin_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform public.medsupply_require_admin();
  update public.admin_notification_recipients r
  set read_at = coalesce(r.read_at, now())
  where r.id = p_notification_id and r.recipient_id = v_uid;
  return found;
end;
$$;

-- RLS: recipients and devices are user-owned; event metadata is Admin-readable.
alter table public.admin_notification_events enable row level security;
alter table public.admin_notification_recipients enable row level security;
alter table public.admin_push_devices enable row level security;
alter table public.admin_notification_push_outbox enable row level security;
alter table public.admin_offer_stock_notification_state enable row level security;

revoke all on table public.admin_notification_events,
  public.admin_notification_recipients,
  public.admin_push_devices,
  public.admin_notification_push_outbox,
  public.admin_offer_stock_notification_state
  from public, anon, authenticated;

grant select on table public.admin_notification_events to authenticated;
grant select on table public.admin_notification_recipients to authenticated;
grant select on table public.admin_push_devices to authenticated;

create policy admin_notification_events_select_admin
  on public.admin_notification_events
  for select to authenticated
  using (public.is_admin());

create policy admin_notification_recipients_select_own
  on public.admin_notification_recipients
  for select to authenticated
  using (recipient_id = (select auth.uid()) and public.is_admin());

create policy admin_push_devices_select_own
  on public.admin_push_devices
  for select to authenticated
  using (account_id = (select auth.uid()) and public.is_admin());

-- Privileged internal functions cannot be executed by client roles.
revoke all on function public.medsupply_create_admin_notification(public.admin_notification_event_type,text,uuid,jsonb,text,uuid,uuid,uuid,uuid)
  from public, anon, authenticated;
revoke all on function public.medsupply_profile_notification_trigger() from public, anon, authenticated;
revoke all on function public.medsupply_order_notification_trigger() from public, anon, authenticated;
revoke all on function public.medsupply_stock_notification_bucket(integer) from public, anon, authenticated;
revoke all on function public.medsupply_offer_stock_notification_trigger() from public, anon, authenticated;

revoke all on function public.register_admin_push_device(text,public.admin_push_platform,text)
  from public, anon, authenticated;
revoke all on function public.deactivate_admin_push_device(uuid)
  from public, anon, authenticated;
revoke all on function public.list_admin_notifications(integer,integer)
  from public, anon, authenticated;
revoke all on function public.mark_admin_notification_read(uuid)
  from public, anon, authenticated;

grant execute on function public.register_admin_push_device(text,public.admin_push_platform,text) to authenticated;
grant execute on function public.deactivate_admin_push_device(uuid) to authenticated;
grant execute on function public.list_admin_notifications(integer,integer) to authenticated;
grant execute on function public.mark_admin_notification_read(uuid) to authenticated;

commit;
