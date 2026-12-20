-- Step 3.7.4: Accurate shared unread notification count.
-- Apply after Step 3.7.2.

begin;

do $$
begin
  if to_regclass('public.admin_notification_recipients') is null
     or to_regclass('public.admin_notification_events') is null then
    raise exception 'Unread count migration failed: shared notification tables are missing';
  end if;
end;
$$;

create or replace function public.count_unread_notifications()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  return (
    select count(*)::bigint
    from public.admin_notification_recipients r
    join public.admin_notification_events e
      on e.id = r.event_id
    where r.recipient_id = v_uid
      and r.read_at is null
  );
end;
$$;

revoke all on function public.count_unread_notifications()
  from public, anon, authenticated;

grant execute on function public.count_unread_notifications()
  to authenticated;

commit;