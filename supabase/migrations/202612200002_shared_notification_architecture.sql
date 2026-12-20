-- Step 3.7.2: Shared notification architecture foundation.
-- Source work only: intentionally not applied to any database.
-- Generalizes the deployed Step 3.7.1 Admin foundation in place while preserving its tables,
-- Admin event/RPC behavior, and the existing stock/order notification triggers.

begin;

-- Preflight: this migration is for the applied 202612200001 notification foundation.
do $$
declare
  missing_table text;
begin
  foreach missing_table in array array[
    'admin_notification_events',
    'admin_notification_recipients',
    'admin_push_devices',
    'admin_notification_push_outbox',
    'admin_offer_stock_notification_state'
  ] loop
    if to_regclass('public.' || missing_table) is null then
      raise exception 'Shared notification preflight failed: required table public.% is missing', missing_table;
    end if;
  end loop;

  if to_regprocedure('public.list_admin_notifications(integer,integer)') is null
     or to_regprocedure('public.mark_admin_notification_read(uuid)') is null
     or to_regprocedure('public.register_admin_push_device(text,public.admin_push_platform,text)') is null
     or to_regprocedure('public.deactivate_admin_push_device(uuid)') is null
     or to_regprocedure('public.medsupply_create_admin_notification(public.admin_notification_event_type,text,uuid,jsonb,text,uuid,uuid,uuid,uuid)') is null then
    raise exception 'Shared notification preflight failed: required deployed Admin notification RPC/signature is missing';
  end if;

  if to_regprocedure('public.medsupply_require_admin()') is null
     or pg_get_function_result(to_regprocedure('public.medsupply_require_admin()')) <> 'uuid' then
    raise exception 'Shared notification preflight failed: public.medsupply_require_admin() must exist and return uuid';
  end if;

  if to_regprocedure('public.is_admin()') is null
     or pg_get_function_result(to_regprocedure('public.is_admin()')) <> 'boolean' then
    raise exception 'Shared notification preflight failed: public.is_admin() must exist and return boolean';
  end if;

  if to_regclass('public.notification_events') is not null
     or to_regclass('public.notification_recipients') is not null
     or to_regclass('public.push_devices') is not null
     or to_regclass('public.push_outbox') is not null then
    raise exception 'Shared notification preflight failed: generic notification compatibility objects already exist';
  end if;
end $$;

-- Keep the existing event table and infrastructure. Add a role-neutral audience and text event key
-- so Admin enum values remain compatible while future Pharmacist event types do not require enum churn.
alter table public.admin_notification_events
  add column audience_role public.user_role not null default 'admin';

alter table public.admin_notification_events
  add column event_key text;

update public.admin_notification_events
set event_key = event_type::text
where event_key is null;

alter table public.admin_notification_events
  alter column event_key set not null;

alter table public.admin_notification_events
  alter column event_type type text
  using event_type::text;

alter table public.admin_notification_events
  drop constraint if exists admin_notification_events_entity_type,
  drop constraint if exists admin_notification_events_references;

alter table public.admin_notification_events
  add constraint admin_notification_events_entity_type check (
    btrim(entity_type) <> ''
    and (
      (event_type = 'pharmacist_pending' and entity_type = 'pharmacist')
      or (event_type = 'order_pending' and entity_type = 'order')
      or (event_type in ('offer_low_stock', 'offer_out_of_stock') and entity_type = 'offer')
      or event_type not in ('pharmacist_pending', 'order_pending', 'offer_low_stock', 'offer_out_of_stock')
    )
  ),
  add constraint admin_notification_events_references check (
    entity_id is not null
    and (
      (event_type = 'pharmacist_pending' and pharmacist_id is not null and entity_id = pharmacist_id
        and order_id is null and provider_id is null and product_id is null)
      or (event_type = 'order_pending' and order_id is not null and entity_id = order_id
        and pharmacist_id is null and provider_id is null and product_id is null)
      or (event_type in ('offer_low_stock', 'offer_out_of_stock')
        and provider_id is not null and product_id is not null and entity_id = provider_id)
      or event_type not in ('pharmacist_pending', 'order_pending', 'offer_low_stock', 'offer_out_of_stock')
    )
  );

create index admin_notification_events_event_key_idx
  on public.admin_notification_events (event_key);

-- Generic compatibility views keep existing deployed tables and names authoritative.
create view public.notification_events
with (security_invoker = true)
as
select
  id,
  audience_role,
  event_key,
  event_type,
  entity_type,
  entity_id,
  pharmacist_id,
  order_id,
  provider_id,
  product_id,
  payload,
  dedup_key,
  created_at
from public.admin_notification_events;

create view public.notification_recipients
with (security_invoker = true)
as
select
  r.id,
  r.event_id,
  r.recipient_id,
  r.read_at,
  r.created_at,
  e.audience_role
from public.admin_notification_recipients r
join public.admin_notification_events e on e.id = r.event_id;

create view public.push_devices
with (security_invoker = true)
as
select
  id,
  account_id,
  push_token,
  platform,
  device_name,
  is_active,
  created_at,
  updated_at,
  last_seen_at
from public.admin_push_devices;

create view public.push_outbox
with (security_invoker = true)
as
select
  id,
  event_id,
  recipient_id,
  device_id,
  status,
  attempt_count,
  next_attempt_at,
  claimed_at,
  last_attempt_at,
  delivered_at,
  last_error,
  provider_message_id,
  created_at,
  updated_at
from public.admin_notification_push_outbox;

-- Role-neutral server-side fan-out. Internal trigger use remains revoked from client roles.
create function public.medsupply_create_notification(
  p_audience_role public.user_role,
  p_event_type text,
  p_entity_type text,
  p_entity_id uuid,
  p_payload jsonb,
  p_dedup_key text,
  p_recipient_ids uuid[] default null,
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
  v_admin_or_recipient_id uuid;
  v_device_id uuid;
begin
  if p_audience_role is null or p_audience_role not in ('admin', 'pharmacist') then
    raise exception 'Notification audience role must be Admin or Pharmacist' using errcode = '22023';
  end if;
  if p_event_type is null or btrim(p_event_type) = '' then
    raise exception 'Notification event type is required' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Notification payload must be a JSON object' using errcode = '22023';
  end if;

  insert into public.admin_notification_events (
    audience_role,
    event_key,
    event_type,
    entity_type,
    entity_id,
    pharmacist_id,
    order_id,
    provider_id,
    product_id,
    payload,
    dedup_key
  ) values (
    p_audience_role,
    p_event_type,
    p_event_type,
    p_entity_type,
    p_entity_id,
    p_pharmacist_id,
    p_order_id,
    p_provider_id,
    p_product_id,
    p_payload,
    p_dedup_key
  )
  on conflict (dedup_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id into v_event_id
    from public.admin_notification_events
    where dedup_key = p_dedup_key;
    return v_event_id;
  end if;

  for v_admin_or_recipient_id in
    select p.id
    from public.profiles p
    where p.role = p_audience_role
      and (p_recipient_ids is null or p.id = any(p_recipient_ids))
  loop
    insert into public.admin_notification_recipients (event_id, recipient_id)
    values (v_event_id, v_admin_or_recipient_id)
    on conflict (event_id, recipient_id) do nothing;

    for v_device_id in
      select d.id
      from public.admin_push_devices d
      where d.account_id = v_admin_or_recipient_id and d.is_active
    loop
      insert into public.admin_notification_push_outbox (
        event_id, recipient_id, device_id, status, next_attempt_at
      ) values (
        v_event_id, v_admin_or_recipient_id, v_device_id, 'pending', now()
      )
      on conflict (event_id, recipient_id, device_id) do nothing;
    end loop;
  end loop;

  return v_event_id;
end;
$$;

-- Compatibility wrapper: preserve the deployed Step 3.7.1 Admin event function.
create or replace function public.medsupply_create_admin_notification(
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
begin
  return public.medsupply_create_notification(
    'admin',
    p_event_type::text,
    p_entity_type,
    p_entity_id,
    p_payload,
    p_dedup_key,
    null,
    p_pharmacist_id,
    p_order_id,
    p_provider_id,
    p_product_id
  );
end;
$$;

-- Role-neutral notification RPCs.
create function public.list_notifications(p_offset integer default 0, p_limit integer default 25)
returns table (
  notification_id uuid,
  event_id uuid,
  event_type text,
  audience_role public.user_role,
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
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_uid and p.role in ('admin', 'pharmacist')
  ) then
    raise exception 'Notification access requires an Admin or Pharmacist account' using errcode = '42501';
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid notification pagination' using errcode = '22023';
  end if;

  return query
  select r.id,
         e.id,
         e.event_key,
         e.audience_role,
         e.entity_type,
         e.entity_id,
         e.payload,
         r.read_at,
         r.created_at
  from public.admin_notification_recipients r
  join public.admin_notification_events e on e.id = r.event_id
  where r.recipient_id = v_uid
    and e.audience_role = (
      select p.role from public.profiles p where p.id = v_uid
    )
  order by r.created_at desc, r.id asc
  offset p_offset limit p_limit;
end;
$$;

create function public.mark_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.admin_notification_recipients r
  set read_at = coalesce(r.read_at, now())
  where r.id = p_notification_id
    and r.recipient_id = v_uid;
  return found;
end;
$$;

create function public.register_push_device(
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
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_uid and p.role in ('admin', 'pharmacist')
  ) then
    raise exception 'Push registration requires an Admin or Pharmacist account' using errcode = '42501';
  end if;
  if v_token = '' or length(v_token) > 1024 then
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

create function public.deactivate_push_device(p_device_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  update public.admin_push_devices d
  set is_active = false, updated_at = now()
  where d.id = p_device_id and d.account_id = v_uid;
  return found;
end;
$$;

-- Keep deployed Admin RPC compatibility while routing through the shared implementation.
drop function if exists public.list_admin_notifications(integer, integer);
create function public.list_admin_notifications(p_offset integer default 0, p_limit integer default 25)
returns table (
  notification_id uuid,
  event_id uuid,
  event_type text,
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
  v_uid uuid := public.medsupply_require_admin();
begin
  return query
  select n.notification_id,
         n.event_id,
         n.event_type,
         n.entity_type,
         n.entity_id,
         n.payload,
         n.read_at,
         n.created_at
  from public.list_notifications(p_offset, p_limit) n
  where n.audience_role = 'admin';
end;
$$;

create or replace function public.mark_admin_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
begin
  perform public.medsupply_require_admin();
  return public.mark_notification_read(p_notification_id);
end;
$$;

create or replace function public.register_admin_push_device(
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
begin
  perform public.medsupply_require_admin();
  return public.register_push_device(p_push_token, p_platform, p_device_name);
end;
$$;

create or replace function public.deactivate_admin_push_device(p_device_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
volatile
as $$
begin
  perform public.medsupply_require_admin();
  return public.deactivate_push_device(p_device_id);
end;
$$;

-- Role-neutral RLS: recipients own read state; devices own registration; event visibility follows audience role.
drop policy if exists admin_notification_events_select_admin on public.admin_notification_events;
drop policy if exists admin_notification_recipients_select_own on public.admin_notification_recipients;
drop policy if exists admin_push_devices_select_own on public.admin_push_devices;

create policy notification_events_select_audience
  on public.admin_notification_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.admin_notification_recipients r
      join public.profiles p on p.id = r.recipient_id
      where r.event_id = admin_notification_events.id
        and r.recipient_id = (select auth.uid())
        and p.role = audience_role
    )
  );

create policy notification_recipients_select_own
  on public.admin_notification_recipients
  for select to authenticated
  using (
    recipient_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = recipient_id
        and p.role in ('admin', 'pharmacist')
    )
  );

create policy push_devices_select_own
  on public.admin_push_devices
  for select to authenticated
  using (
    account_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = account_id
        and p.role in ('admin', 'pharmacist')
    )
  );

-- Views and RPC privileges.
grant select on public.notification_events to authenticated;
grant select on public.notification_recipients to authenticated;
grant select on public.push_devices to authenticated;

revoke all on view public.push_outbox from public, anon, authenticated;

revoke all on function public.medsupply_create_notification(public.user_role,text,text,uuid,jsonb,text,uuid[],uuid,uuid,uuid,uuid)
  from public, anon, authenticated;

revoke all on function public.list_notifications(integer,integer)
  from public, anon, authenticated;
grant execute on function public.list_notifications(integer,integer) to authenticated;

revoke all on function public.mark_notification_read(uuid)
  from public, anon, authenticated;
grant execute on function public.mark_notification_read(uuid) to authenticated;

revoke all on function public.register_push_device(text,public.admin_push_platform,text)
  from public, anon, authenticated;
grant execute on function public.register_push_device(text,public.admin_push_platform,text) to authenticated;

revoke all on function public.deactivate_push_device(uuid)
  from public, anon, authenticated;
grant execute on function public.deactivate_push_device(uuid) to authenticated;

revoke all on function public.list_admin_notifications(integer,integer)
  from public, anon, authenticated;
grant execute on function public.list_admin_notifications(integer,integer) to authenticated;

revoke all on function public.mark_admin_notification_read(uuid)
  from public, anon, authenticated;
grant execute on function public.mark_admin_notification_read(uuid) to authenticated;

revoke all on function public.register_admin_push_device(text,public.admin_push_platform,text)
  from public, anon, authenticated;
grant execute on function public.register_admin_push_device(text,public.admin_push_platform,text) to authenticated;

revoke all on function public.deactivate_admin_push_device(uuid)
  from public, anon, authenticated;
grant execute on function public.deactivate_admin_push_device(uuid) to authenticated;

commit;
