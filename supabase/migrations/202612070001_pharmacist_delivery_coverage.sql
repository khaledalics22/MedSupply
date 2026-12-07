begin;

create or replace function public.get_eligible_delivery_provider_ids()
returns table (provider_type text, provider_id uuid)
language plpgsql
stable
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_user_id uuid;
  v_role public.user_role;
  v_area_id text;
  v_city_id text;
  v_governorate_id text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return;
  end if;

  select p.role, p.area_id
    into v_role, v_area_id
  from public.profiles p
  where p.id = v_user_id;

  if v_role is distinct from 'pharmacist'::public.user_role then
    return;
  end if;

  if v_area_id is null then
    return;
  end if;

  select a.city_id, c.governorate_id
    into v_city_id, v_governorate_id
  from public.egypt_areas a
  join public.egypt_cities c on c.id = a.city_id
  join public.egypt_governorates g on g.id = c.governorate_id
  where a.id = v_area_id
    and a.is_active = true
    and c.is_active = true
    and g.is_active = true;

  if v_city_id is null or v_governorate_id is null then
    return;
  end if;

  return query
  select 'store'::text, s.store_id
  from public.store_delivery_areas s
  join public.stores provider
    on provider.id = s.store_id
   and provider.status = 'active'::public.provider_status
   and provider.deleted_at is null
  where
    s.area_id = v_area_id
    or (
      s.area_id is null
      and s.city_id = v_city_id
      and s.city_id is not null
    )
    or (
      s.area_id is null
      and s.city_id is null
      and s.governorate_id = v_governorate_id
    )

  union

  select 'manufacturer'::text, m.manufacturer_id
  from public.manufacturer_delivery_areas m
  join public.manufacturers provider
    on provider.id = m.manufacturer_id
   and provider.status = 'active'::public.provider_status
   and provider.deleted_at is null
  where
    m.area_id = v_area_id
    or (
      m.area_id is null
      and m.city_id = v_city_id
      and m.city_id is not null
    )
    or (
      m.area_id is null
      and m.city_id is null
      and m.governorate_id = v_governorate_id
    );
end;
$$;

revoke all on function public.get_eligible_delivery_provider_ids() from public, anon;
grant execute on function public.get_eligible_delivery_provider_ids() to authenticated;

commit;
