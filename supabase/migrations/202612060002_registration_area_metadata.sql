begin;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_area_id text;
  v_role text;
begin
  v_role := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'role'), '');
  v_area_id := null;

    if v_role = 'pharmacist' then
    v_area_id := nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'area_id'), '');

    if v_area_id is null then
        raise exception 'A valid area is required for Pharmacist registration.'
        using errcode = '23502';
    end if;
    end if;
  if v_area_id is not null then
    if not exists (
      select 1
      from public.egypt_areas a
      where a.id = v_area_id
        and a.is_active = true
    ) then
      raise exception 'Selected area is invalid or inactive.'
        using errcode = '23503';
    end if;
  end if;

  insert into public.profiles (
    id, legacy_id, role, full_name, email, phone, profile_picture,
    pharmacy_name, pharmacy_address, area_id, account_status, rejection_reason,
    created_at, updated_at
  )
  values (
    new.id,
    null,
    'pharmacist'::public.user_role,
    coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'Pharmacist'),
    new.email,
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'phone'), ''),
    null,
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'pharmacy_name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'pharmacy_address'), ''),
    v_area_id,
    'pending'::public.pharmacist_account_status,
    null,
    coalesce(new.created_at, pg_catalog.now()),
    pg_catalog.now()
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

commit;
