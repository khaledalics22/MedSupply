begin;

alter table public.profiles
  add column if not exists pharmacy_image_urls text[] not null default '{}'::text[];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pharmacy-registration-images',
  'pharmacy-registration-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "pharmacy_registration_images_insert_own" on storage.objects;
create policy "pharmacy_registration_images_insert_own"
on storage.objects
for insert
with check (
  auth.role() = 'authenticated'
  and bucket_id = 'pharmacy-registration-images'
  and auth.uid()::text = (storage.foldername(name))[1]
);

drop policy if exists "pharmacy_registration_images_select_own_or_admin" on storage.objects;
create policy "pharmacy_registration_images_select_own_or_admin"
on storage.objects
for select
using (
  auth.role() = 'authenticated'
  and bucket_id = 'pharmacy-registration-images'
  and (
    auth.uid()::text = (storage.foldername(name))[1]
    or public.is_profile_admin()
  )
);

drop policy if exists "pharmacy_registration_images_delete_own" on storage.objects;
create policy "pharmacy_registration_images_delete_own"
on storage.objects
for delete
using (
  auth.role() = 'authenticated'
  and bucket_id = 'pharmacy-registration-images'
  and auth.uid()::text = (storage.foldername(name))[1]
);

commit;
