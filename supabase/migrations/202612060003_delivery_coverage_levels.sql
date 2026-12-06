begin;

-- Drop old primary keys before making area_id nullable.
alter table public.store_delivery_areas
  drop constraint if exists store_delivery_areas_pkey;

alter table public.manufacturer_delivery_areas
  drop constraint if exists manufacturer_delivery_areas_pkey;
-- Egypt delivery coverage supports governorate, city/district, or specific area levels.
-- Existing assignments are intentionally cleared; no backfill is required.

alter table public.egypt_cities
  drop constraint if exists egypt_cities_id_governorate_id_unique;
alter table public.egypt_cities
  add constraint egypt_cities_id_governorate_id_unique unique (id, governorate_id);

alter table public.egypt_areas
  drop constraint if exists egypt_areas_id_city_id_unique;
alter table public.egypt_areas
  add constraint egypt_areas_id_city_id_unique unique (id, city_id);

alter table public.store_delivery_areas
  add column if not exists governorate_id text,
  add column if not exists city_id text,
  alter column area_id drop not null;

alter table public.manufacturer_delivery_areas
  add column if not exists governorate_id text,
  add column if not exists city_id text,
  alter column area_id drop not null;

truncate table public.store_delivery_areas;
truncate table public.manufacturer_delivery_areas;

alter table public.store_delivery_areas
  drop constraint if exists store_delivery_governorate_fk,
  drop constraint if exists store_delivery_city_hierarchy_fk,
  drop constraint if exists store_delivery_area_hierarchy_fk,
  drop constraint if exists store_delivery_valid_level_check;
alter table public.store_delivery_areas
  add constraint store_delivery_governorate_fk
    foreign key (governorate_id)
    references public.egypt_governorates(id)
    on delete restrict,
  add constraint store_delivery_city_hierarchy_fk
    foreign key (city_id, governorate_id)
    references public.egypt_cities(id, governorate_id)
    on delete restrict,
  add constraint store_delivery_area_hierarchy_fk
    foreign key (area_id, city_id)
    references public.egypt_areas(id, city_id)
    on delete restrict,
  add constraint store_delivery_valid_level_check
    check (
      (governorate_id is not null and city_id is null and area_id is null)
      or
      (governorate_id is not null and city_id is not null and area_id is null)
      or
      (governorate_id is not null and city_id is not null and area_id is not null)
    );

alter table public.manufacturer_delivery_areas
  drop constraint if exists manufacturer_delivery_governorate_fk,
  drop constraint if exists manufacturer_delivery_city_hierarchy_fk,
  drop constraint if exists manufacturer_delivery_area_hierarchy_fk,
  drop constraint if exists manufacturer_delivery_valid_level_check;
alter table public.manufacturer_delivery_areas
  add constraint manufacturer_delivery_governorate_fk
    foreign key (governorate_id)
    references public.egypt_governorates(id)
    on delete restrict,
  add constraint manufacturer_delivery_city_hierarchy_fk
    foreign key (city_id, governorate_id)
    references public.egypt_cities(id, governorate_id)
    on delete restrict,
  add constraint manufacturer_delivery_area_hierarchy_fk
    foreign key (area_id, city_id)
    references public.egypt_areas(id, city_id)
    on delete restrict,
  add constraint manufacturer_delivery_valid_level_check
    check (
      (governorate_id is not null and city_id is null and area_id is null)
      or
      (governorate_id is not null and city_id is not null and area_id is null)
      or
      (governorate_id is not null and city_id is not null and area_id is not null)
    );

create unique index if not exists store_delivery_governorate_unique_idx
  on public.store_delivery_areas(store_id, governorate_id)
  where city_id is null and area_id is null;
create unique index if not exists store_delivery_city_unique_idx
  on public.store_delivery_areas(store_id, governorate_id, city_id)
  where area_id is null and city_id is not null;
create unique index if not exists store_delivery_area_unique_idx
  on public.store_delivery_areas(store_id, governorate_id, city_id, area_id)
  where area_id is not null;

create unique index if not exists manufacturer_delivery_governorate_unique_idx
  on public.manufacturer_delivery_areas(manufacturer_id, governorate_id)
  where city_id is null and area_id is null;
create unique index if not exists manufacturer_delivery_city_unique_idx
  on public.manufacturer_delivery_areas(manufacturer_id, governorate_id, city_id)
  where area_id is null and city_id is not null;
create unique index if not exists manufacturer_delivery_area_unique_idx
  on public.manufacturer_delivery_areas(manufacturer_id, governorate_id, city_id, area_id)
  where area_id is not null;

create index if not exists store_delivery_governorate_id_idx on public.store_delivery_areas(governorate_id);
create index if not exists store_delivery_city_id_idx on public.store_delivery_areas(governorate_id, city_id);
create index if not exists store_delivery_area_id_idx on public.store_delivery_areas(city_id, area_id);
create index if not exists manufacturer_delivery_governorate_id_idx on public.manufacturer_delivery_areas(governorate_id);
create index if not exists manufacturer_delivery_city_id_idx on public.manufacturer_delivery_areas(governorate_id, city_id);
create index if not exists manufacturer_delivery_area_id_idx on public.manufacturer_delivery_areas(city_id, area_id);

create or replace function public.normalize_delivery_coverage(coverage jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
set row_security = off
as $$
declare
  item jsonb;
  v_governorate_id text;
  v_city_id text;
  v_area_id text;
  normalized jsonb := '[]'::jsonb;
begin
  if coverage is null or jsonb_typeof(coverage) <> 'array' or jsonb_array_length(coverage) = 0 then
    raise exception 'At least one delivery coverage entry is required.' using errcode = '23514';
  end if;

  for item in select value from jsonb_array_elements(coverage)
  loop
    v_governorate_id := nullif(pg_catalog.btrim(item ->> 'governorate_id'), '');
    v_city_id := nullif(pg_catalog.btrim(item ->> 'city_id'), '');
    v_area_id := nullif(pg_catalog.btrim(item ->> 'area_id'), '');

    if v_governorate_id is null then
      raise exception 'Every delivery coverage entry requires a governorate.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.egypt_governorates g where g.id = v_governorate_id and g.is_active = true) then
      raise exception 'Invalid or inactive governorate.' using errcode = '23503';
    end if;
    if v_city_id is not null and not exists (
      select 1 from public.egypt_cities c
      where c.id = v_city_id and c.governorate_id = v_governorate_id and c.is_active = true
    ) then
      raise exception 'City does not belong to the selected governorate.' using errcode = '23514';
    end if;
    if v_area_id is not null and not exists (
      select 1 from public.egypt_areas a
      where a.id = v_area_id and a.city_id = v_city_id and a.is_active = true
    ) then
      raise exception 'Area does not belong to the selected city.' using errcode = '23514';
    end if;

    if v_city_id is null then
      normalized := (select coalesce(jsonb_agg(n), '[]'::jsonb)
                     from jsonb_array_elements(normalized) n
                     where n ->> 'governorate_id' <> v_governorate_id)
                    || jsonb_build_array(jsonb_build_object('governorate_id', v_governorate_id));
    elsif v_area_id is null then
      if not exists (select 1 from jsonb_array_elements(normalized) n
                     where n ->> 'governorate_id' = v_governorate_id and (n ->> 'city_id') is null) then
        normalized := (select coalesce(jsonb_agg(n), '[]'::jsonb)
                       from jsonb_array_elements(normalized) n
                       where not (n ->> 'governorate_id' = v_governorate_id and n ->> 'city_id' = v_city_id))
                      || jsonb_build_array(jsonb_build_object('governorate_id', v_governorate_id, 'city_id', v_city_id));
      end if;
   else
  if not exists (
    select 1
    from jsonb_array_elements(normalized) n
    where n ->> 'governorate_id' = v_governorate_id
      and (
        n ->> 'city_id' is null
        or (
          n ->> 'city_id' = v_city_id
          and n ->> 'area_id' is null
        )
      )
  ) then
    if not exists (
      select 1
      from jsonb_array_elements(normalized) n
      where n ->> 'governorate_id' = v_governorate_id
        and n ->> 'city_id' = v_city_id
        and n ->> 'area_id' = v_area_id
    ) then
      normalized := normalized || jsonb_build_array(
        jsonb_build_object(
          'governorate_id', v_governorate_id,
          'city_id', v_city_id,
          'area_id', v_area_id
        )
      );
    end if;
  end if;
end if;
  end loop;

  return normalized;
end;
$$;

revoke all on function public.normalize_delivery_coverage(jsonb) from public, anon, authenticated;

create or replace function public.replace_store_delivery_coverage(target_store_id uuid, coverage jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare normalized jsonb; item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can replace provider delivery coverage.' using errcode = '42501'; end if;
  if not exists (select 1 from public.stores s where s.id = target_store_id and s.deleted_at is null) then raise exception 'Store not found.' using errcode = 'P0002'; end if;
  normalized := public.normalize_delivery_coverage(coverage);
  delete from public.store_delivery_areas where store_id = target_store_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.store_delivery_areas(store_id, governorate_id, city_id, area_id)
    values (target_store_id, item ->> 'governorate_id', nullif(item ->> 'city_id', ''), nullif(item ->> 'area_id', ''));
  end loop;
end;
$$;

create or replace function public.replace_manufacturer_delivery_coverage(target_manufacturer_id uuid, coverage jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare normalized jsonb; item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can replace provider delivery coverage.' using errcode = '42501'; end if;
  if not exists (select 1 from public.manufacturers m where m.id = target_manufacturer_id and m.deleted_at is null) then raise exception 'Manufacturer not found.' using errcode = 'P0002'; end if;
  normalized := public.normalize_delivery_coverage(coverage);
  delete from public.manufacturer_delivery_areas where manufacturer_id = target_manufacturer_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.manufacturer_delivery_areas(manufacturer_id, governorate_id, city_id, area_id)
    values (target_manufacturer_id, item ->> 'governorate_id', nullif(item ->> 'city_id', ''), nullif(item ->> 'area_id', ''));
  end loop;
end;
$$;

create or replace function public.create_store_with_delivery_coverage(provider jsonb, coverage jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  target_store_id uuid;
  normalized jsonb;
  item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can create stores.' using errcode = '42501'; end if;
  normalized := public.normalize_delivery_coverage(coverage);
  insert into public.stores(name, description, image_url, address, phone, contact_person, status, minimum_order_value)
  values (
    pg_catalog.btrim(provider ->> 'name'), nullif(pg_catalog.btrim(provider ->> 'description'), ''),
    nullif(pg_catalog.btrim(provider ->> 'image'), ''), pg_catalog.btrim(provider ->> 'address'),
    pg_catalog.btrim(provider ->> 'phone'), pg_catalog.btrim(provider ->> 'contactPerson'),
    (provider ->> 'status')::public.provider_status, (provider ->> 'minimumOrderValue')::numeric
  ) returning id into target_store_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.store_delivery_areas(store_id, governorate_id, city_id, area_id)
    values (target_store_id, item ->> 'governorate_id', nullif(item ->> 'city_id', ''), nullif(item ->> 'area_id', ''));
  end loop;
  return target_store_id;
end;
$$;

create or replace function public.create_manufacturer_with_delivery_coverage(provider jsonb, coverage jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare
  target_manufacturer_id uuid;
  normalized jsonb;
  item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can create manufacturers.' using errcode = '42501'; end if;
  normalized := public.normalize_delivery_coverage(coverage);
  insert into public.manufacturers(name, description, image_url, address, phone, contact_person, status, minimum_order_value)
  values (
    pg_catalog.btrim(provider ->> 'name'), nullif(pg_catalog.btrim(provider ->> 'description'), ''),
    nullif(pg_catalog.btrim(provider ->> 'image'), ''), pg_catalog.btrim(provider ->> 'address'),
    pg_catalog.btrim(provider ->> 'phone'), pg_catalog.btrim(provider ->> 'contactPerson'),
    (provider ->> 'status')::public.provider_status, (provider ->> 'minimumOrderValue')::numeric
  ) returning id into target_manufacturer_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.manufacturer_delivery_areas(manufacturer_id, governorate_id, city_id, area_id)
    values (target_manufacturer_id, item ->> 'governorate_id', nullif(item ->> 'city_id', ''), nullif(item ->> 'area_id', ''));
  end loop;
  return target_manufacturer_id;
end;
$$;

create or replace function public.update_store_with_delivery_coverage(target_store_id uuid, provider jsonb, coverage jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare normalized jsonb; item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can update stores.' using errcode='42501'; end if;
  normalized:=public.normalize_delivery_coverage(coverage);
  update public.stores set name=pg_catalog.btrim(provider->>'name'),description=nullif(pg_catalog.btrim(provider->>'description'),''),image_url=nullif(pg_catalog.btrim(provider->>'image'),''),address=pg_catalog.btrim(provider->>'address'),phone=pg_catalog.btrim(provider->>'phone'),contact_person=pg_catalog.btrim(provider->>'contactPerson'),status=(provider->>'status')::public.provider_status,minimum_order_value=(provider->>'minimumOrderValue')::numeric,updated_at=pg_catalog.now() where id=target_store_id and deleted_at is null;
  if not found then raise exception 'Store not found.' using errcode='P0002'; end if;
  delete from public.store_delivery_areas where store_id=target_store_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.store_delivery_areas(store_id,governorate_id,city_id,area_id) values(target_store_id,item->>'governorate_id',nullif(item->>'city_id',''),nullif(item->>'area_id','')); 
  end loop;
  return target_store_id;
end; $$;

create or replace function public.update_manufacturer_with_delivery_coverage(target_manufacturer_id uuid, provider jsonb, coverage jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
declare normalized jsonb; item jsonb;
begin
  if not public.is_profile_admin() then raise exception 'Only administrators can update manufacturers.' using errcode='42501'; end if;
  normalized:=public.normalize_delivery_coverage(coverage);
  update public.manufacturers set name=pg_catalog.btrim(provider->>'name'),description=nullif(pg_catalog.btrim(provider->>'description'),''),image_url=nullif(pg_catalog.btrim(provider->>'image'),''),address=pg_catalog.btrim(provider->>'address'),phone=pg_catalog.btrim(provider->>'phone'),contact_person=pg_catalog.btrim(provider->>'contactPerson'),status=(provider->>'status')::public.provider_status,minimum_order_value=(provider->>'minimumOrderValue')::numeric,updated_at=pg_catalog.now() where id=target_manufacturer_id and deleted_at is null;
  if not found then raise exception 'Manufacturer not found.' using errcode='P0002'; end if;
  delete from public.manufacturer_delivery_areas where manufacturer_id=target_manufacturer_id;
  for item in select value from jsonb_array_elements(normalized) loop
    insert into public.manufacturer_delivery_areas(manufacturer_id,governorate_id,city_id,area_id) values(target_manufacturer_id,item->>'governorate_id',nullif(item->>'city_id',''),nullif(item->>'area_id','')); 
  end loop;
  return target_manufacturer_id;
end; $$;

revoke all on function public.replace_store_delivery_coverage(uuid, jsonb) from public, anon;
revoke all on function public.replace_manufacturer_delivery_coverage(uuid, jsonb) from public, anon;
revoke all on function public.create_store_with_delivery_coverage(jsonb, jsonb) from public, anon;
revoke all on function public.create_manufacturer_with_delivery_coverage(jsonb, jsonb) from public, anon;
revoke all on function public.update_store_with_delivery_coverage(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.update_manufacturer_with_delivery_coverage(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.replace_store_delivery_coverage(uuid, jsonb) to authenticated;
grant execute on function public.replace_manufacturer_delivery_coverage(uuid, jsonb) to authenticated;
grant execute on function public.create_store_with_delivery_coverage(jsonb, jsonb) to authenticated;
grant execute on function public.create_manufacturer_with_delivery_coverage(jsonb, jsonb) to authenticated;
grant execute on function public.update_store_with_delivery_coverage(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.update_manufacturer_with_delivery_coverage(uuid, jsonb, jsonb) to authenticated;

commit;
