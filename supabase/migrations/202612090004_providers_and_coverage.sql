-- Migration 4 of 8: providers and delivery coverage.

begin;

select set_config(
  'search_path',
  'public, ' || (select quote_ident(n.nspname) from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'citext'),
  true
);

create table public.providers (
  id uuid primary key default gen_random_uuid(),
  provider_type public.provider_type not null,
  name text not null,
  normalized_name text generated always as (public.medsupply_canon(name)) stored,
  description text,
  image_url text,
  phone text not null,
  email citext,
  contact_person text,
  rating numeric(2, 1),
  minimum_order_value numeric(12, 2) not null default 0,
  certification text,
  status public.provider_status not null default 'active',
  deleted_at timestamptz,
  created_by uuid references public.profiles (id) on delete restrict on update restrict,
  updated_by uuid references public.profiles (id) on delete restrict on update restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint providers_name_nonblank check (btrim(name) <> ''),
  constraint providers_phone_nonblank check (btrim(phone) <> ''),
  constraint providers_rating_range check (rating is null or (rating >= 0 and rating <= 5)),
  constraint providers_minimum_order_value_nonnegative check (minimum_order_value >= 0),
  constraint providers_store_fields check (provider_type = 'store' or rating is null),
  constraint providers_manufacturer_fields check (provider_type = 'manufacturer' or certification is null),
  constraint providers_deleted_inactive check (deleted_at is null or status = 'inactive')
);

create unique index providers_active_name_per_type_idx
  on public.providers (provider_type, normalized_name)
  where deleted_at is null;
create index providers_type_status_idx on public.providers (provider_type, status) where deleted_at is null;
create index providers_created_by_idx on public.providers (created_by);
create index providers_updated_by_idx on public.providers (updated_by);

create function public.medsupply_providers_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.provider_type <> old.provider_type
     or new.created_at <> old.created_at
     or new.created_by is distinct from old.created_by then
    raise exception 'Provider id, type, and creation metadata are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger providers_guard
  before update on public.providers
  for each row execute function public.medsupply_providers_guard();

create trigger providers_set_updated_at
  before update on public.providers
  for each row execute function public.medsupply_set_updated_at();

create trigger providers_no_delete
  before delete on public.providers
  for each row execute function public.medsupply_reject_mutation();

create trigger providers_no_truncate
  before truncate on public.providers
  for each statement execute function public.medsupply_reject_mutation();

-- Delivery coverage

create table public.provider_delivery_areas (
  provider_id uuid not null references public.providers (id) on delete restrict on update restrict,
  governorate_id text not null references public.egypt_governorates (id) on delete restrict on update restrict,
  city_id text references public.egypt_cities (id) on delete restrict on update restrict,
  area_id text references public.egypt_areas (id) on delete restrict on update restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint provider_delivery_areas_level check (city_id is not null or area_id is null),
  constraint provider_delivery_areas_unique
    unique nulls not distinct (provider_id, governorate_id, city_id, area_id)
);

create index provider_delivery_areas_location_idx
  on public.provider_delivery_areas (governorate_id, city_id, area_id);
create index provider_delivery_areas_city_idx on public.provider_delivery_areas (city_id);
create index provider_delivery_areas_area_idx on public.provider_delivery_areas (area_id);

-- Validates hierarchy, provider state, and non-overlap; serialized per provider.
create function public.medsupply_coverage_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('medsupply.provider_coverage:' || new.provider_id::text, 0));

  if not exists (select 1 from public.providers p where p.id = new.provider_id and p.deleted_at is null) then
    raise exception 'Coverage cannot be changed for a missing or deleted provider' using errcode = '55000';
  end if;

  if not public.medsupply_geo_path_valid(new.governorate_id, new.city_id, new.area_id) then
    raise exception 'Invalid delivery location: the city must belong to the governorate, the area to the city, and all must be active'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.provider_delivery_areas e
    where e.provider_id = new.provider_id
      and e.governorate_id = new.governorate_id
      and (
        new.city_id is null
        or e.city_id is null
        or (new.area_id is null and e.city_id = new.city_id)
        or (new.area_id is not null and e.city_id = new.city_id and (e.area_id is null or e.area_id = new.area_id))
      )
  ) then
    raise exception 'Delivery coverage overlaps an existing coverage record for this provider' using errcode = '23505';
  end if;

  return new;
end;
$$;

create trigger provider_delivery_areas_validate
  before insert on public.provider_delivery_areas
  for each row execute function public.medsupply_coverage_validate();

-- Coverage is replaced (delete and recreate), never edited.
create trigger provider_delivery_areas_no_update
  before update on public.provider_delivery_areas
  for each row execute function public.medsupply_reject_mutation();

create trigger provider_delivery_areas_no_truncate
  before truncate on public.provider_delivery_areas
  for each statement execute function public.medsupply_reject_mutation();

create function public.medsupply_provider_covers_area(p_provider_id uuid, p_area_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.medsupply_geo_area_path(p_area_id) g
    join public.provider_delivery_areas d on d.provider_id = p_provider_id
    where g.is_usable
      and (
        d.area_id = p_area_id
        or (d.area_id is null and d.city_id = g.city_id)
        or (d.city_id is null and d.governorate_id = g.governorate_id)
      )
  )
$$;

-- Provider RPCs

create function public.create_provider(p_input jsonb)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
  v_type_text text;
begin
  perform public.medsupply_jsonb_check_keys(p_input, array[
    'provider_type', 'name', 'description', 'image_url', 'phone', 'email',
    'contact_person', 'rating', 'minimum_order_value', 'certification'
  ]);

  v_type_text := public.medsupply_jsonb_text(p_input, 'provider_type', true);
  if v_type_text not in ('store', 'manufacturer') then
    raise exception 'provider_type must be store or manufacturer' using errcode = '22023';
  end if;
  v_row.provider_type := v_type_text::public.provider_type;

  v_row.name := public.medsupply_jsonb_text(p_input, 'name', true);
  v_row.phone := public.medsupply_jsonb_text(p_input, 'phone', true);
  v_row.description := public.medsupply_jsonb_text(p_input, 'description', false);
  v_row.image_url := public.medsupply_jsonb_text(p_input, 'image_url', false);
  v_row.contact_person := public.medsupply_jsonb_text(p_input, 'contact_person', false);
  v_row.certification := public.medsupply_jsonb_text(p_input, 'certification', false);
  v_row.email := public.medsupply_jsonb_text(p_input, 'email', false);
  if v_row.email is not null and position('@' in v_row.email::text) < 2 then
    raise exception 'email is not a valid address' using errcode = '22023';
  end if;

  if p_input ? 'rating' and jsonb_typeof(p_input -> 'rating') <> 'null' then
    v_row.rating := public.medsupply_jsonb_numeric(p_input, 'rating', 0, 5, 1);
  end if;
  v_row.minimum_order_value := 0;
  if p_input ? 'minimum_order_value' then
    v_row.minimum_order_value := public.medsupply_jsonb_numeric(p_input, 'minimum_order_value', 0, 9999999999.99, 2);
  end if;

  if v_row.provider_type = 'manufacturer' and v_row.rating is not null then
    raise exception 'rating applies to Stores only' using errcode = '22023';
  end if;
  if v_row.provider_type = 'store' and v_row.certification is not null then
    raise exception 'certification applies to Manufacturers only' using errcode = '22023';
  end if;

  begin
    insert into public.providers (
      provider_type, name, description, image_url, phone, email, contact_person,
      rating, minimum_order_value, certification, created_by, updated_by
    ) values (
      v_row.provider_type, v_row.name, v_row.description, v_row.image_url, v_row.phone,
      v_row.email, v_row.contact_person, v_row.rating, v_row.minimum_order_value,
      v_row.certification, v_admin, v_admin
    )
    returning * into v_row;
  exception when unique_violation then
    raise exception 'An active provider of this type with the same name already exists' using errcode = '23505';
  end;

  return v_row;
end;
$$;

create function public.update_provider(p_provider_id uuid, p_changes jsonb)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
begin
  perform public.medsupply_jsonb_check_keys(p_changes, array[
    'name', 'description', 'image_url', 'phone', 'email',
    'contact_person', 'rating', 'minimum_order_value', 'certification'
  ]);
  if p_changes = '{}'::jsonb then
    raise exception 'No changes supplied' using errcode = '22023';
  end if;

  select * into v_row from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_row.deleted_at is not null then
    raise exception 'A deleted provider cannot be edited; restore it first' using errcode = '55000';
  end if;

  if p_changes ? 'name' then
    v_row.name := public.medsupply_jsonb_text(p_changes, 'name', true);
  end if;
  if p_changes ? 'phone' then
    v_row.phone := public.medsupply_jsonb_text(p_changes, 'phone', true);
  end if;
  if p_changes ? 'description' then
    v_row.description := public.medsupply_jsonb_text(p_changes, 'description', false);
  end if;
  if p_changes ? 'image_url' then
    v_row.image_url := public.medsupply_jsonb_text(p_changes, 'image_url', false);
  end if;
  if p_changes ? 'contact_person' then
    v_row.contact_person := public.medsupply_jsonb_text(p_changes, 'contact_person', false);
  end if;
  if p_changes ? 'email' then
    v_row.email := public.medsupply_jsonb_text(p_changes, 'email', false);
    if v_row.email is not null and position('@' in v_row.email::text) < 2 then
      raise exception 'email is not a valid address' using errcode = '22023';
    end if;
  end if;
  if p_changes ? 'rating' then
    if jsonb_typeof(p_changes -> 'rating') = 'null' then
      v_row.rating := null;
    elsif v_row.provider_type <> 'store' then
      raise exception 'rating applies to Stores only' using errcode = '22023';
    else
      v_row.rating := public.medsupply_jsonb_numeric(p_changes, 'rating', 0, 5, 1);
    end if;
  end if;
  if p_changes ? 'certification' then
    v_row.certification := public.medsupply_jsonb_text(p_changes, 'certification', false);
    if v_row.certification is not null and v_row.provider_type <> 'manufacturer' then
      raise exception 'certification applies to Manufacturers only' using errcode = '22023';
    end if;
  end if;
  if p_changes ? 'minimum_order_value' then
    v_row.minimum_order_value := public.medsupply_jsonb_numeric(p_changes, 'minimum_order_value', 0, 9999999999.99, 2);
  end if;

  begin
    update public.providers
    set name = v_row.name, phone = v_row.phone, description = v_row.description,
        image_url = v_row.image_url, contact_person = v_row.contact_person, email = v_row.email,
        rating = v_row.rating, certification = v_row.certification,
        minimum_order_value = v_row.minimum_order_value, updated_by = v_admin
    where id = p_provider_id
    returning * into v_row;
  exception when unique_violation then
    raise exception 'An active provider of this type with the same name already exists' using errcode = '23505';
  end;

  return v_row;
end;
$$;

-- Offers are made unavailable by the provider trigger created in migration 6.
create function public.activate_provider(p_provider_id uuid)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
begin
  select * into v_row from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_row.deleted_at is not null then
    raise exception 'A deleted provider must be restored before it can be activated' using errcode = '55000';
  end if;
  if v_row.status = 'active' then
    return v_row;
  end if;

  update public.providers set status = 'active', updated_by = v_admin
  where id = p_provider_id returning * into v_row;
  return v_row;
end;
$$;

create function public.deactivate_provider(p_provider_id uuid)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
begin
  select * into v_row from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_row.status = 'inactive' then
    return v_row;
  end if;

  update public.providers set status = 'inactive', updated_by = v_admin
  where id = p_provider_id returning * into v_row;
  return v_row;
end;
$$;

create function public.soft_delete_provider(p_provider_id uuid)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
begin
  select * into v_row from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_row.deleted_at is not null then
    return v_row;
  end if;

  update public.providers set status = 'inactive', deleted_at = now(), updated_by = v_admin
  where id = p_provider_id returning * into v_row;
  return v_row;
end;
$$;

-- A restored provider stays inactive until explicitly activated.
create function public.restore_provider(p_provider_id uuid)
returns public.providers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public.medsupply_require_admin();
  v_row public.providers%rowtype;
begin
  select * into v_row from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_row.deleted_at is null then
    raise exception 'Provider is not deleted' using errcode = '55000';
  end if;

  begin
    update public.providers set deleted_at = null, status = 'inactive', updated_by = v_admin
    where id = p_provider_id returning * into v_row;
  exception when unique_violation then
    raise exception 'Cannot restore: an active provider of this type with the same name exists' using errcode = '23505';
  end;
  return v_row;
end;
$$;

-- Replaces the whole coverage set atomically (delete and recreate). An empty array clears coverage.
create function public.replace_provider_delivery_areas(p_provider_id uuid, p_areas jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider public.providers%rowtype;
  v_elem jsonb;
  v_gov text;
  v_city text;
  v_area text;
  v_count integer := 0;
begin
  perform public.medsupply_require_admin();

  if p_areas is null or jsonb_typeof(p_areas) <> 'array' then
    raise exception 'p_areas must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_areas) > 5000 then
    raise exception 'Too many coverage records' using errcode = '22023';
  end if;

  select * into v_provider from public.providers where id = p_provider_id for update;
  if not found then
    raise exception 'Provider not found' using errcode = 'P0002';
  end if;
  if v_provider.deleted_at is not null then
    raise exception 'Coverage of a deleted provider cannot be changed' using errcode = '55000';
  end if;

  -- Parse everything before modifying anything.
  for v_elem in select value from jsonb_array_elements(p_areas) loop
    perform public.medsupply_jsonb_check_keys(v_elem, array['governorate_id', 'city_id', 'area_id']);
    perform public.medsupply_jsonb_text(v_elem, 'governorate_id', true);
  end loop;

  delete from public.provider_delivery_areas where provider_id = p_provider_id;

  for v_elem in select value from jsonb_array_elements(p_areas) loop
    v_gov := public.medsupply_jsonb_text(v_elem, 'governorate_id', true);
    v_city := public.medsupply_jsonb_text(v_elem, 'city_id', false);
    v_area := public.medsupply_jsonb_text(v_elem, 'area_id', false);
    insert into public.provider_delivery_areas (provider_id, governorate_id, city_id, area_id)
    values (p_provider_id, v_gov, v_city, v_area);
    v_count := v_count + 1;
  end loop;

  update public.providers set updated_by = (select auth.uid()) where id = p_provider_id;
  return v_count;
end;
$$;

-- Pharmacist-facing provider list: active, non-deleted providers covering the caller's area only.
create function public.list_eligible_providers()
returns table (
  id uuid,
  provider_type public.provider_type,
  name text,
  description text,
  image_url text,
  phone text,
  email text,
  contact_person text,
  rating numeric,
  minimum_order_value numeric,
  certification text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_area text;
begin
  select p.area_id into v_area
  from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';
  if not found then
    raise exception 'Approved Pharmacist access required' using errcode = '42501';
  end if;

  return query
  select pr.id, pr.provider_type, pr.name, pr.description, pr.image_url, pr.phone, pr.email::text,
         pr.contact_person, pr.rating, pr.minimum_order_value, pr.certification
  from public.providers pr
  where pr.status = 'active' and pr.deleted_at is null
    and public.medsupply_provider_covers_area(pr.id, v_area)
  order by pr.name, pr.id;
end;
$$;

-- Privileges and RLS

alter table public.providers enable row level security;
alter table public.provider_delivery_areas enable row level security;
revoke all on table public.providers, public.provider_delivery_areas from public, anon, authenticated;
grant select on table public.providers, public.provider_delivery_areas to authenticated;

create policy providers_select_admin on public.providers
  for select to authenticated using (public.is_admin());

create policy provider_delivery_areas_select_admin on public.provider_delivery_areas
  for select to authenticated using (public.is_admin());

revoke all on function
  public.medsupply_providers_guard(),
  public.medsupply_coverage_validate(),
  public.medsupply_provider_covers_area(uuid, text),
  public.create_provider(jsonb),
  public.update_provider(uuid, jsonb),
  public.activate_provider(uuid),
  public.deactivate_provider(uuid),
  public.soft_delete_provider(uuid),
  public.restore_provider(uuid),
  public.replace_provider_delivery_areas(uuid, jsonb),
  public.list_eligible_providers()
from public, anon, authenticated;

grant execute on function
  public.create_provider(jsonb),
  public.update_provider(uuid, jsonb),
  public.activate_provider(uuid),
  public.deactivate_provider(uuid),
  public.soft_delete_provider(uuid),
  public.restore_provider(uuid),
  public.replace_provider_delivery_areas(uuid, jsonb),
  public.list_eligible_providers()
to authenticated;

commit;
