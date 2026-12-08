-- Operator-only procedure: provision the first Admin. NOT a migration; never run by the app or CI.
-- Run from an operator SQL session (login role postgres/supabase_admin), for example the Supabase SQL editor.
--
-- 1. Create the Auth user through the Supabase Dashboard or the server-side Auth Admin API.
--    The registration trigger requires pharmacist registration metadata in user_metadata
--    (full_name, phone, pharmacy_name, pharmacy_address, and the id of an active egypt_areas row);
--    placeholder values are fine because this script clears them. The trigger creates a
--    pending Pharmacist profile; the role can never come from client data.
-- 2. Replace the uuid below with that Auth user's id and run this script once.
--
-- The role-immutability trigger permits a role change only from an operator login (session_user),
-- so API sessions and SECURITY DEFINER RPCs cannot do this.

begin;

do $$
declare
  v_user_id uuid := '00000000-0000-0000-0000-000000000000';
  v_updated integer;
begin
  if v_user_id = '00000000-0000-0000-0000-000000000000' then
    raise exception 'Set v_user_id to the Auth user id first';
  end if;

  update public.profiles
  set role = 'admin',
      account_status = null,
      area_id = null,
      pharmacy_name = null,
      pharmacy_address = null,
      pharmacy_image_urls = '{}',
      approved_by_admin_id = null,
      approved_at = null,
      rejected_by_admin_id = null,
      rejected_at = null,
      rejection_reason = null
  where id = v_user_id
    and role = 'pharmacist'
    and account_status = 'pending';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'Expected exactly one pending profile for %, updated %', v_user_id, v_updated;
  end if;
end $$;

commit;
