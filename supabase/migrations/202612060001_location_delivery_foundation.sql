-- MedSupply Egyptian location and provider delivery-area foundation.
-- Source: Open Admin Data Egypt Administrative Divisions
-- https://github.com/open-admin-data/egypt-administrative-divisions
-- License: CC-BY-4.0
-- Dataset: 27 governorates, 365 districts/cities, 5716 shiyakhas/areas

begin;

create table if not exists public.egypt_governorates (
  id text primary key,
  name_ar text not null,
  name_en text not null,
  name_slug text not null,
  is_active boolean not null default true,
  source_url text not null default 'https://github.com/open-admin-data/egypt-administrative-divisions',
  license_name text not null default 'CC-BY-4.0',
  created_at timestamptz not null default now(),
  constraint egypt_governorates_name_ar_required check (btrim(name_ar) <> ''),
  constraint egypt_governorates_name_en_required check (btrim(name_en) <> '')
);

create table if not exists public.egypt_cities (
  id text primary key,
  governorate_id text not null references public.egypt_governorates(id) on delete restrict,
  name_ar text not null,
  name_en text not null,
  name_slug text not null,
  is_active boolean not null default true,
  source_url text not null default 'https://github.com/open-admin-data/egypt-administrative-divisions',
  license_name text not null default 'CC-BY-4.0',
  created_at timestamptz not null default now(),
  constraint egypt_cities_name_ar_required check (btrim(name_ar) <> ''),
  constraint egypt_cities_name_en_required check (btrim(name_en) <> '')
);

create table if not exists public.egypt_areas (
  id text primary key,
  city_id text not null references public.egypt_cities(id) on delete restrict,
  name_ar text not null,
  name_en text not null,
  name_slug text not null,
  is_active boolean not null default true,
  source_url text not null default 'https://github.com/open-admin-data/egypt-administrative-divisions',
  license_name text not null default 'CC-BY-4.0',
  created_at timestamptz not null default now(),
  constraint egypt_areas_name_ar_required check (btrim(name_ar) <> ''),
  constraint egypt_areas_name_en_required check (btrim(name_en) <> '')
);

create index if not exists egypt_cities_governorate_id_idx
  on public.egypt_cities(governorate_id);
create index if not exists egypt_areas_city_id_idx
  on public.egypt_areas(city_id);

alter table public.profiles
  add column if not exists area_id text references public.egypt_areas(id) on delete restrict;

create index if not exists profiles_area_id_idx
  on public.profiles(area_id);

create table if not exists public.store_delivery_areas (
  store_id uuid not null references public.stores(id) on delete cascade,
  area_id text not null references public.egypt_areas(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (store_id, area_id)
);

create table if not exists public.manufacturer_delivery_areas (
  manufacturer_id uuid not null references public.manufacturers(id) on delete cascade,
  area_id text not null references public.egypt_areas(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (manufacturer_id, area_id)
);

create index if not exists store_delivery_areas_area_id_idx
  on public.store_delivery_areas(area_id);
create index if not exists manufacturer_delivery_areas_area_id_idx
  on public.manufacturer_delivery_areas(area_id);

grant update (area_id)
  on table public.profiles
  to authenticated;

grant select
  on table
    public.egypt_governorates,
    public.egypt_cities,
    public.egypt_areas
  to authenticated;

grant select, insert, update, delete
  on table
    public.store_delivery_areas,
    public.manufacturer_delivery_areas
  to authenticated;

alter table public.egypt_governorates enable row level security;
alter table public.egypt_cities enable row level security;
alter table public.egypt_areas enable row level security;
alter table public.store_delivery_areas enable row level security;
alter table public.manufacturer_delivery_areas enable row level security;

-- Authenticated users can browse active location records.
drop policy if exists "egypt_governorates_select_authenticated_active" on public.egypt_governorates;
create policy "egypt_governorates_select_authenticated_active"
  on public.egypt_governorates
  for select
  to authenticated
  using (is_active = true or public.is_profile_admin());

drop policy if exists "egypt_governorates_manage_admin" on public.egypt_governorates;
create policy "egypt_governorates_manage_admin"
  on public.egypt_governorates
  for all
  to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

drop policy if exists "egypt_cities_select_authenticated_active" on public.egypt_cities;
create policy "egypt_cities_select_authenticated_active"
  on public.egypt_cities
  for select
  to authenticated
  using (is_active = true or public.is_profile_admin());

drop policy if exists "egypt_cities_manage_admin" on public.egypt_cities;
create policy "egypt_cities_manage_admin"
  on public.egypt_cities
  for all
  to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

drop policy if exists "egypt_areas_select_authenticated_active" on public.egypt_areas;
create policy "egypt_areas_select_authenticated_active"
  on public.egypt_areas
  for select
  to authenticated
  using (is_active = true or public.is_profile_admin());

drop policy if exists "egypt_areas_manage_admin" on public.egypt_areas;
create policy "egypt_areas_manage_admin"
  on public.egypt_areas
  for all
  to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

-- Delivery-area assignments are readable to authenticated users and writable only by Admins.
drop policy if exists "store_delivery_areas_select_authenticated" on public.store_delivery_areas;
create policy "store_delivery_areas_select_authenticated"
  on public.store_delivery_areas
  for select
  to authenticated
  using (true);

drop policy if exists "store_delivery_areas_manage_admin" on public.store_delivery_areas;
create policy "store_delivery_areas_manage_admin"
  on public.store_delivery_areas
  for all
  to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

drop policy if exists "manufacturer_delivery_areas_select_authenticated" on public.manufacturer_delivery_areas;
create policy "manufacturer_delivery_areas_select_authenticated"
  on public.manufacturer_delivery_areas
  for select
  to authenticated
  using (true);

drop policy if exists "manufacturer_delivery_areas_manage_admin" on public.manufacturer_delivery_areas;
create policy "manufacturer_delivery_areas_manage_admin"
  on public.manufacturer_delivery_areas
  for all
  to authenticated
  using (public.is_profile_admin())
  with check (public.is_profile_admin());

comment on table public.egypt_governorates is 'Egypt administrative divisions from Open Admin Data (CC-BY-4.0): https://github.com/open-admin-data/egypt-administrative-divisions';
comment on table public.egypt_cities is 'Egypt city/district divisions from Open Admin Data (CC-BY-4.0): https://github.com/open-admin-data/egypt-administrative-divisions';
comment on table public.egypt_areas is 'Egypt shiyakha/area divisions from Open Admin Data (CC-BY-4.0): https://github.com/open-admin-data/egypt-administrative-divisions';

commit;
