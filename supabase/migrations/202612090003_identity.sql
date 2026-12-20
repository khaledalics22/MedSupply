-- Migration 3 of 8: identity. profiles, registration and email-sync triggers, account RPCs, storage bucket.

begin;

-- Resolve citext from the schema where it is actually installed (never assumed).
select set_config(
  'search_path',
  'public, ' || (select quote_ident(n.nspname) from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'citext'),
  true
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict on update restrict,
  role public.user_role not null,
  full_name text not null,
  email citext not null,
  phone text,
  pharmacy_name text,
  pharmacy_address text,
  pharmacy_image_urls text[] not null default '{}',
  area_id text references public.egypt_areas (id) on delete restrict on update restrict,
  account_status public.account_status,
  approved_by_admin_id uuid references public.profiles (id) on delete restrict on update restrict,
  approved_at timestamptz,
  rejected_by_admin_id uuid references public.profiles (id) on delete restrict on update restrict,
  rejected_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_email_key unique (email),
  constraint profiles_full_name_nonblank check (btrim(full_name) <> ''),
  constraint profiles_email_nonblank check (btrim(email::text) <> ''),
  constraint profiles_image_urls_no_nulls check (array_position(pharmacy_image_urls, null) is null),
  constraint profiles_approver_not_self check (approved_by_admin_id is null or approved_by_admin_id <> id),
  constraint profiles_rejecter_not_self check (rejected_by_admin_id is null or rejected_by_admin_id <> id),
  constraint profiles_role_status check (
    (role = 'admin' and account_status is null)
    or (role = 'pharmacist' and account_status is not null)
  ),
  constraint profiles_admin_clean check (
    role <> 'admin' or (
      area_id is null and pharmacy_name is null and pharmacy_address is null
      and pharmacy_image_urls = '{}'
      and approved_by_admin_id is null and approved_at is null
      and rejected_by_admin_id is null and rejected_at is null
      and rejection_reason is null
    )
  ),
  constraint profiles_pharmacist_required check (
    role <> 'pharmacist' or (
      phone is not null and btrim(phone) <> ''
      and pharmacy_name is not null and btrim(pharmacy_name) <> ''
      and pharmacy_address is not null and btrim(pharmacy_address) <> ''
      and area_id is not null
    )
  ),
  constraint profiles_status_metadata check (
    role <> 'pharmacist' or case account_status
      when 'pending' then
        approved_by_admin_id is null and approved_at is null
        and rejected_by_admin_id is null and rejected_at is null and rejection_reason is null
      when 'approved' then
        approved_by_admin_id is not null and approved_at is not null
        and rejected_by_admin_id is null and rejected_at is null and rejection_reason is null
      when 'inactive' then
        approved_by_admin_id is not null and approved_at is not null
        and rejected_by_admin_id is null and rejected_at is null and rejection_reason is null
      when 'rejected' then
        approved_by_admin_id is null and approved_at is null
        and rejected_by_admin_id is not null and rejected_at is not null
        and rejection_reason is not null and btrim(rejection_reason) <> ''
    end
  )
);

create index profiles_role_account_status_idx on public.profiles (role, account_status);
create index profiles_area_id_idx on public.profiles (area_id);
create index profiles_approved_by_admin_id_idx on public.profiles (approved_by_admin_id);
create index profiles_rejected_by_admin_id_idx on public.profiles (rejected_by_admin_id);

-- Trigger functions

create function public.medsupply_profiles_validate_actors()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approved_by_admin_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.approved_by_admin_id and p.role = 'admin'
  ) then
    raise exception 'approved_by_admin_id must reference an Admin profile' using errcode = '23514';
  end if;
  if new.rejected_by_admin_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.rejected_by_admin_id and p.role = 'admin'
  ) then
    raise exception 'rejected_by_admin_id must reference an Admin profile' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- session_user is the login role: operator SQL sessions are "postgres"/"supabase_admin",
-- API calls (including SECURITY DEFINER RPCs) are "authenticator".
create function public.medsupply_profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_operator boolean := session_user in ('postgres', 'supabase_admin');
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'Profile id and created_at are immutable' using errcode = '42501';
  end if;

  if new.email::text is distinct from old.email::text
     and coalesce(current_setting('medsupply.email_sync', true), '') <> 'on' then
    raise exception 'Profile email changes only through Auth email synchronization' using errcode = '42501';
  end if;

  if new.role <> old.role then
    if not v_operator then
      raise exception 'Profile role is immutable' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.account_status is distinct from old.account_status and not v_operator then
    if old.account_status is null or new.account_status is null
       or not (old.account_status::text || '>' || new.account_status::text) = any (array[
         'pending>approved', 'pending>rejected', 'approved>inactive', 'inactive>approved'
       ]) then
      raise exception 'Account status transition % -> % is not allowed', old.account_status, new.account_status
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_validate_actors
  before insert or update on public.profiles
  for each row execute function public.medsupply_profiles_validate_actors();

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.medsupply_profiles_guard();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.medsupply_set_updated_at();

create trigger profiles_no_delete
  before delete on public.profiles
  for each row execute function public.medsupply_reject_mutation();

create trigger profiles_no_truncate
  before truncate on public.profiles
  for each statement execute function public.medsupply_reject_mutation();

-- Role helpers (also evaluated by RLS policies)

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  )
$$;

create function public.is_approved_pharmacist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved'
  )
$$;

create function public.medsupply_require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

-- Registration: always a pending Pharmacist; role and status in client metadata are ignored.

create function public.medsupply_validate_image_paths(p_user uuid, p_value jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_paths text[] := '{}';
  v_elem jsonb;
  v_path text;
  v_prefix text := p_user::text || '/';
begin
  if p_value is null or jsonb_typeof(p_value) <> 'array' then
    raise exception 'pharmacy_image_urls must be an array of storage object paths' using errcode = '22023';
  end if;
  if jsonb_array_length(p_value) > 10 then
    raise exception 'At most 10 pharmacy images are allowed' using errcode = '22023';
  end if;
  for v_elem in select value from jsonb_array_elements(p_value) loop
    if jsonb_typeof(v_elem) <> 'string' then
      raise exception 'pharmacy_image_urls must contain strings' using errcode = '22023';
    end if;
    v_path := v_elem #>> '{}';
    if left(v_path, length(v_prefix)) <> v_prefix
       or length(v_path) = length(v_prefix)
       or length(v_path) > 500
       or v_path ~ '(^|/)\.\.?(/|$)'
       or v_path ~ '[[:cntrl:]]' then
      raise exception 'Invalid storage object path: paths must be inside the owner folder' using errcode = '22023';
    end if;
    v_paths := v_paths || v_path;
  end loop;
  return v_paths;
end;
$$;

create function public.medsupply_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := case when jsonb_typeof(new.raw_user_meta_data) = 'object' then new.raw_user_meta_data else '{}'::jsonb end;
  v_full_name text;
  v_phone text;
  v_pharmacy_name text;
  v_pharmacy_address text;
  v_area_id text;
  v_images text[] := '{}';
begin
  if new.email is null or btrim(new.email) = '' then
    raise exception 'An email address is required for registration' using errcode = '22023';
  end if;

  v_full_name := public.medsupply_jsonb_text(v_meta, 'full_name', true);
  v_phone := public.medsupply_jsonb_text(v_meta, 'phone', true);
  v_pharmacy_name := public.medsupply_jsonb_text(v_meta, 'pharmacy_name', true);
  v_pharmacy_address := public.medsupply_jsonb_text(v_meta, 'pharmacy_address', true);
  v_area_id := public.medsupply_jsonb_text(v_meta, 'area_id', true);

  if not exists (select 1 from public.medsupply_geo_area_path(v_area_id) p where p.is_usable) then
    raise exception 'area_id does not reference an active delivery area' using errcode = '22023';
  end if;

  if v_meta ? 'pharmacy_image_urls' then
    v_images := public.medsupply_validate_image_paths(new.id, v_meta -> 'pharmacy_image_urls');
  end if;

  insert into public.profiles (
    id, role, full_name, email, phone, pharmacy_name, pharmacy_address,
    pharmacy_image_urls, area_id, account_status
  ) values (
    new.id, 'pharmacist', v_full_name, new.email::text, v_phone, v_pharmacy_name, v_pharmacy_address,
    v_images, v_area_id, 'pending'
  );
  return new;
end;
$$;

create function public.medsupply_sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not distinct from old.email then
    return null;
  end if;
  if new.email is null or btrim(new.email) = '' then
    raise exception 'The Auth email cannot be blank' using errcode = '22023';
  end if;
  perform set_config('medsupply.email_sync', 'on', true);
  update public.profiles set email = new.email::text where id = new.id;
  perform set_config('medsupply.email_sync', 'off', true);
  return null;
end;
$$;

create trigger medsupply_on_auth_user_created
  after insert on auth.users
  for each row execute function public.medsupply_handle_new_user();

create trigger medsupply_on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.medsupply_sync_profile_email();

-- Profile and account RPCs

-- Caller must already be authorized and must hold the target row lock.
create function public.medsupply_apply_pharmacist_patch(p_target uuid, p_changes jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  perform public.medsupply_jsonb_check_keys(
    p_changes,
    array['full_name', 'phone', 'pharmacy_name', 'pharmacy_address', 'pharmacy_image_urls', 'area_id']
  );
  if p_changes = '{}'::jsonb then
    raise exception 'No changes supplied' using errcode = '22023';
  end if;

  select * into v_row from public.profiles where id = p_target;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;

  if p_changes ? 'full_name' then
    v_row.full_name := public.medsupply_jsonb_text(p_changes, 'full_name', true);
  end if;
  if p_changes ? 'phone' then
    v_row.phone := public.medsupply_jsonb_text(p_changes, 'phone', true);
  end if;
  if p_changes ? 'pharmacy_name' then
    v_row.pharmacy_name := public.medsupply_jsonb_text(p_changes, 'pharmacy_name', true);
  end if;
  if p_changes ? 'pharmacy_address' then
    v_row.pharmacy_address := public.medsupply_jsonb_text(p_changes, 'pharmacy_address', true);
  end if;
  if p_changes ? 'area_id' then
    v_row.area_id := public.medsupply_jsonb_text(p_changes, 'area_id', true);
    if not exists (select 1 from public.medsupply_geo_area_path(v_row.area_id) p where p.is_usable) then
      raise exception 'area_id does not reference an active delivery area' using errcode = '22023';
    end if;
  end if;
  if p_changes ? 'pharmacy_image_urls' then
    v_row.pharmacy_image_urls := public.medsupply_validate_image_paths(p_target, p_changes -> 'pharmacy_image_urls');
  end if;

  update public.profiles
  set full_name = v_row.full_name,
      phone = v_row.phone,
      pharmacy_name = v_row.pharmacy_name,
      pharmacy_address = v_row.pharmacy_address,
      area_id = v_row.area_id,
      pharmacy_image_urls = v_row.pharmacy_image_urls
  where id = p_target
  returning * into v_row;

  return v_row;
end;
$$;

create function public.update_my_profile(p_changes jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_row from public.profiles where id = v_uid for update;
  if not found or v_row.role <> 'pharmacist' or v_row.account_status not in ('pending', 'approved') then
    raise exception 'Profile cannot be edited in its current state' using errcode = '42501';
  end if;

  return public.medsupply_apply_pharmacist_patch(v_uid, p_changes);
end;
$$;

create function public.admin_update_pharmacist_profile(p_target_id uuid, p_changes jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  perform public.medsupply_require_admin();

  select * into v_row from public.profiles where id = p_target_id for update;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;

  return public.medsupply_apply_pharmacist_patch(p_target_id, p_changes);
end;
$$;

create function public.approve_pharmacist(p_target_id uuid)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.profiles%rowtype;
begin
  select * into v_row from public.profiles where id = p_target_id for update;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;
  if v_row.account_status <> 'pending' then
    raise exception 'Only pending accounts can be approved (current status: %)', v_row.account_status using errcode = '55000';
  end if;

  update public.profiles
  set account_status = 'approved', approved_by_admin_id = v_admin, approved_at = now()
  where id = p_target_id
  returning * into v_row;
  return v_row;
end;
$$;

create function public.reject_pharmacist(p_target_id uuid, p_reason text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.profiles%rowtype;
begin
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A rejection reason is required' using errcode = '22023';
  end if;

  select * into v_row from public.profiles where id = p_target_id for update;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;
  if v_row.account_status <> 'pending' then
    raise exception 'Only pending accounts can be rejected (current status: %)', v_row.account_status using errcode = '55000';
  end if;

  update public.profiles
  set account_status = 'rejected', rejected_by_admin_id = v_admin, rejected_at = now(),
      rejection_reason = btrim(p_reason)
  where id = p_target_id
  returning * into v_row;
  return v_row;
end;
$$;

create function public.deactivate_pharmacist(p_target_id uuid)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  perform public.medsupply_require_admin();

  select * into v_row from public.profiles where id = p_target_id for update;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;
  if v_row.account_status <> 'approved' then
    raise exception 'Only approved accounts can be deactivated (current status: %)', v_row.account_status using errcode = '55000';
  end if;

  update public.profiles set account_status = 'inactive' where id = p_target_id returning * into v_row;
  return v_row;
end;
$$;

-- Original approval metadata is preserved.
create function public.reactivate_pharmacist(p_target_id uuid)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
begin
  perform public.medsupply_require_admin();

  select * into v_row from public.profiles where id = p_target_id for update;
  if not found or v_row.role <> 'pharmacist' then
    raise exception 'Pharmacist profile not found' using errcode = 'P0002';
  end if;
  if v_row.account_status <> 'inactive' then
    raise exception 'Only inactive accounts can be reactivated (current status: %)', v_row.account_status using errcode = '55000';
  end if;

  update public.profiles set account_status = 'approved' where id = p_target_id returning * into v_row;
  return v_row;
end;
$$;

-- Table privileges and RLS: reads only, no direct writes.

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_admin());

-- Function privileges

revoke all on function
  public.medsupply_profiles_validate_actors(),
  public.medsupply_profiles_guard(),
  public.is_admin(),
  public.is_approved_pharmacist(),
  public.medsupply_require_admin(),
  public.medsupply_validate_image_paths(uuid, jsonb),
  public.medsupply_handle_new_user(),
  public.medsupply_sync_profile_email(),
  public.medsupply_apply_pharmacist_patch(uuid, jsonb),
  public.update_my_profile(jsonb),
  public.admin_update_pharmacist_profile(uuid, jsonb),
  public.approve_pharmacist(uuid),
  public.reject_pharmacist(uuid, text),
  public.deactivate_pharmacist(uuid),
  public.reactivate_pharmacist(uuid)
from public, anon, authenticated;

grant execute on function
  public.is_admin(),
  public.is_approved_pharmacist(),
  public.update_my_profile(jsonb),
  public.admin_update_pharmacist_profile(uuid, jsonb),
  public.approve_pharmacist(uuid),
  public.reject_pharmacist(uuid, text),
  public.deactivate_pharmacist(uuid),
  public.reactivate_pharmacist(uuid)
to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function
      public.medsupply_handle_new_user(),
      public.medsupply_sync_profile_email()
    to supabase_auth_admin;
  end if;
end $$;

-- Storage: private bucket for pharmacy registration images (object paths are stored, not signed URLs).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pharmacy-registration-images', 'pharmacy-registration-images', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists pharmacy_registration_images_insert_own on storage.objects;
drop policy if exists pharmacy_registration_images_select_own_or_admin on storage.objects;
drop policy if exists pharmacy_registration_images_delete_own on storage.objects;

create policy pharmacy_registration_images_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'pharmacy-registration-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy pharmacy_registration_images_select_own_or_admin on storage.objects
  for select to authenticated
  using (
    bucket_id = 'pharmacy-registration-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

create policy pharmacy_registration_images_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'pharmacy-registration-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

do $$
declare
  v_pol record;
begin
  for v_pol in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname not like 'pharmacy_registration_images_%'
      and (coalesce(qual, '') like '%pharmacy-registration-images%' or coalesce(with_check, '') like '%pharmacy-registration-images%')
  loop
    raise warning 'Unrelated storage policy "%" references the registration bucket and was left untouched; review it.', v_pol.policyname;
  end loop;
end $$;

commit;
