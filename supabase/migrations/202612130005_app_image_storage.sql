begin;

alter table public.profiles
  add column if not exists profile_picture text;

alter table public.profiles
  drop constraint if exists profiles_profile_picture_url;
alter table public.profiles
  add constraint profiles_profile_picture_url check (
    profile_picture is null
    or btrim(profile_picture) = ''
    or profile_picture ~* '^https?://[^[:space:]]+$'
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'app-images', 'app-images', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists app_images_insert_own on storage.objects;
drop policy if exists app_images_delete_own on storage.objects;
drop policy if exists app_images_profile_insert on storage.objects;
drop policy if exists app_images_profile_delete on storage.objects;
drop policy if exists app_images_providers_insert on storage.objects;
drop policy if exists app_images_providers_delete on storage.objects;
drop policy if exists app_images_products_insert on storage.objects;
drop policy if exists app_images_products_delete on storage.objects;
drop policy if exists app_images_select_public on storage.objects;

create policy app_images_profile_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'app-images'
    and (storage.foldername(name))[1] = 'profile'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_profile_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'app-images'
    and (storage.foldername(name))[1] = 'profile'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_providers_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'app-images'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'providers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_providers_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'app-images'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'providers'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_products_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'app-images'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'products'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_products_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'app-images'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'products'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

create policy app_images_select_public on storage.objects
  for select to public
  using (bucket_id = 'app-images');

create or replace function public.medsupply_apply_pharmacist_patch(p_target uuid, p_changes jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles%rowtype;
  v_caller uuid := (select auth.uid());
begin
  if v_caller is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_caller <> p_target and not public.is_admin() then
    raise exception 'You cannot modify another Pharmacist profile' using errcode = '42501';
  end if;

  perform public.medsupply_jsonb_check_keys(
    p_changes,
    array['full_name', 'phone', 'pharmacy_name', 'pharmacy_address', 'pharmacy_image_urls', 'area_id', 'profile_picture']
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
  if p_changes ? 'profile_picture' then
    v_row.profile_picture := public.medsupply_jsonb_text(p_changes, 'profile_picture', false);
  end if;

  update public.profiles
  set full_name = v_row.full_name,
      phone = v_row.phone,
      pharmacy_name = v_row.pharmacy_name,
      pharmacy_address = v_row.pharmacy_address,
      area_id = v_row.area_id,
      pharmacy_image_urls = v_row.pharmacy_image_urls,
      profile_picture = v_row.profile_picture
  where id = p_target
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.medsupply_apply_pharmacist_patch(uuid, jsonb)
from public, anon, authenticated;

grant execute on function
  public.update_my_profile(jsonb),
  public.admin_update_pharmacist_profile(uuid, jsonb)
to authenticated;

commit;
