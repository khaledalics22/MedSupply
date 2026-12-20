-- Step 3.7.6: Push outbox claim/completion RPCs for a server-side worker.
-- Source work only: intentionally not applied to any database.

begin;

do $$
begin
  if to_regclass('public.admin_notification_push_outbox') is null
     or to_regclass('public.admin_notification_events') is null
     or to_regclass('public.admin_push_devices') is null then
    raise exception 'Push outbox migration failed: required notification outbox, event, or device tables are missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_notification_events'
      and column_name = 'event_key'
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_notification_events'
      and column_name = 'event_type'
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_notification_events'
      and column_name = 'audience_role'
  ) then
    raise exception 'Push outbox migration failed: shared notification event columns are missing';
  end if;
end;
$$;

alter table public.admin_notification_push_outbox
  add column if not exists claim_generation bigint not null default 0;

alter table public.admin_notification_push_outbox
  add column if not exists receipt_deadline_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'admin_notification_push_outbox_claim_generation_nonnegative'
      and conrelid = 'public.admin_notification_push_outbox'::regclass
  ) then
    alter table public.admin_notification_push_outbox
      add constraint admin_notification_push_outbox_claim_generation_nonnegative
      check (claim_generation >= 0);
  end if;
end;
$$;

create index if not exists admin_notification_push_outbox_receipt_idx
  on public.admin_notification_push_outbox (status, next_attempt_at, provider_message_id, receipt_deadline_at)
  where status = 'sending' and provider_message_id is not null;

create or replace function public.claim_push_outbox(p_limit integer default 25)
returns table (
  outbox_id uuid,
  event_id uuid,
  recipient_id uuid,
  device_id uuid,
  push_token text,
  event_type text,
  audience_role text,
  payload jsonb,
  attempt_count integer,
  claim_generation bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Push outbox worker access required' using errcode = '42501';
  end if;

  return query
  with claimable as (
    select o.id
    from public.admin_notification_push_outbox o
    join public.admin_push_devices d on d.id = o.device_id
    where d.is_active
      and o.attempt_count < 20
      and (
        (o.status in ('pending', 'failed') and o.next_attempt_at <= now())
        or (o.status = 'sending' and o.provider_message_id is null
            and o.claimed_at is not null and o.claimed_at < now() - interval '10 minutes')
      )
    order by o.next_attempt_at asc, o.created_at asc
    for update of o skip locked
    limit v_limit
  )
  update public.admin_notification_push_outbox o
  set status = 'sending',
      provider_message_id = null,
      receipt_deadline_at = null,
      claimed_at = now(),
      last_attempt_at = now(),
      attempt_count = o.attempt_count + 1,
      claim_generation = o.claim_generation + 1,
      updated_at = now()
  from claimable c
  where o.id = c.id
  returning o.id, o.event_id, o.recipient_id, o.device_id,
    (select d.push_token from public.admin_push_devices d where d.id = o.device_id),
    (select e.event_type from public.admin_notification_events e where e.id = o.event_id),
    (select e.audience_role::text from public.admin_notification_events e where e.id = o.event_id),
    (select e.payload from public.admin_notification_events e where e.id = o.event_id),
    o.attempt_count,
    o.claim_generation;
end;
$$;

create or replace function public.record_push_ticket(
  p_outbox_id uuid,
  p_claim_generation bigint,
  p_ticket_id text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Push outbox worker access required' using errcode = '42501';
  end if;

  if p_ticket_id is null or btrim(p_ticket_id) = '' then
    raise exception 'Push ticket ID is required' using errcode = '22023';
  end if;

  update public.admin_notification_push_outbox o
  set provider_message_id = p_ticket_id,
      claimed_at = null,
      last_error = null,
      receipt_deadline_at = now() + interval '24 hours',
      next_attempt_at = now() + interval '30 seconds',
      updated_at = now()
  where o.id = p_outbox_id
    and o.status = 'sending'
    and o.claim_generation = p_claim_generation;

  return found;
end;
$$;

create or replace function public.defer_push_receipt(
  p_outbox_id uuid,
  p_claim_generation bigint,
  p_delay_seconds integer default 30
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Push outbox worker access required' using errcode = '42501';
  end if;

  update public.admin_notification_push_outbox o
  set next_attempt_at = now() + make_interval(secs => greatest(coalesce(p_delay_seconds, 30), 30)),
      updated_at = now()
  where o.id = p_outbox_id
    and o.status = 'sending'
    and o.claim_generation = p_claim_generation
    and o.provider_message_id is not null
    and (o.receipt_deadline_at is null or o.receipt_deadline_at > now());

  return found;
end;
$$;

create or replace function public.list_push_receipts(p_limit integer default 25)
returns table (
  outbox_id uuid,
  device_id uuid,
  ticket_id text,
  claim_generation bigint,
  event_type text,
  audience_role text,
  payload jsonb,
  attempt_count integer,
  receipt_deadline_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Push outbox worker access required' using errcode = '42501';
  end if;

  return query
  select o.id,
         o.device_id,
         o.provider_message_id,
         o.claim_generation,
         e.event_type,
         e.audience_role::text,
         e.payload,
         o.attempt_count,
         o.receipt_deadline_at
  from public.admin_notification_push_outbox o
  join public.admin_notification_events e on e.id = o.event_id
  where o.status = 'sending'
    and o.provider_message_id is not null
    and o.next_attempt_at <= now()
  order by o.next_attempt_at asc, o.created_at asc
  limit v_limit;
end;
$$;

create or replace function public.complete_push_outbox(
  p_outbox_id uuid,
  p_claim_generation bigint,
  p_status text,
  p_provider_message_id text default null,
  p_error text default null,
  p_retry_delay_seconds integer default 300,
  p_disable_device boolean default false,
  p_permanent boolean default false
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_device_id uuid;
  v_attempt_count integer;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Push outbox worker access required' using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('delivered', 'failed') then
    raise exception 'Invalid push outbox completion status' using errcode = '22023';
  end if;

  select o.device_id, o.attempt_count
  into v_device_id, v_attempt_count
  from public.admin_notification_push_outbox o
  where o.id = p_outbox_id
    and o.status = 'sending'
    and o.claim_generation = p_claim_generation
  for update;

  if not found then
    return false;
  end if;

  if p_status = 'delivered' then
    update public.admin_notification_push_outbox o
    set status = 'delivered',
        provider_message_id = coalesce(p_provider_message_id, o.provider_message_id),
        last_error = null,
        claimed_at = null,
        receipt_deadline_at = null,
        delivered_at = now(),
        next_attempt_at = now(),
        updated_at = now()
    where o.id = p_outbox_id;
  else
    update public.admin_notification_push_outbox o
    set status = 'failed',
        provider_message_id = coalesce(p_provider_message_id, o.provider_message_id),
        last_error = p_error,
        claimed_at = null,
        receipt_deadline_at = null,
        delivered_at = null,
        next_attempt_at = case
          when p_permanent or v_attempt_count >= 20
            then now() + interval '100 years'
          else now() + make_interval(secs => greatest(coalesce(p_retry_delay_seconds, 300), 60))
        end,
        updated_at = now()
    where o.id = p_outbox_id;
  end if;

  if p_disable_device and v_device_id is not null then
    update public.admin_push_devices d
    set is_active = false,
        updated_at = now()
    where d.id = v_device_id;
  end if;

  return true;
end;
$$;

revoke all on function public.claim_push_outbox(integer)
  from public, anon, authenticated;
revoke all on function public.record_push_ticket(uuid,bigint,text)
  from public, anon, authenticated;
revoke all on function public.defer_push_receipt(uuid,bigint,integer)
  from public, anon, authenticated;
revoke all on function public.list_push_receipts(integer)
  from public, anon, authenticated;
revoke all on function public.complete_push_outbox(uuid,bigint,text,text,text,integer,boolean,boolean)
  from public, anon, authenticated;

do $$
begin
  if to_regrole('service_role') is not null then
    execute 'grant execute on function public.claim_push_outbox(integer) to service_role';
    execute 'grant execute on function public.record_push_ticket(uuid,bigint,text) to service_role';
    execute 'grant execute on function public.defer_push_receipt(uuid,bigint,integer) to service_role';
    execute 'grant execute on function public.list_push_receipts(integer) to service_role';
    execute 'grant execute on function public.complete_push_outbox(uuid,bigint,text,text,text,integer,boolean,boolean) to service_role';
  end if;
end;
$$;

commit;
