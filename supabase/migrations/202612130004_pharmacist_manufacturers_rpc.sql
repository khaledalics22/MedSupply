-- MedSupply Pharmacist manufacturers read RPC.
-- No tables, columns, indexes, enums, RLS policies, or existing RPCs are changed.

begin;

create or replace function public.list_eligible_manufacturers(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  description text,
  image_url text,
  phone text,
  email text,
  contact_person text,
  minimum_order_value numeric,
  certification text,
  status public.provider_status
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_area text;
  v_city text;
  v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then
    raise exception 'Approved Pharmacist or Admin access required' using errcode = '42501';
  end if;

  if p_search is not null and length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;
  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;

  v_search := nullif(public.medsupply_canon(coalesce(p_search, '')), '');

  if public.is_approved_pharmacist() then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'pharmacist'
      and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  select pv.id,
         pv.name,
         pv.description,
         pv.image_url,
         pv.phone,
         pv.email::text,
         pv.contact_person,
         pv.minimum_order_value,
         pv.certification,
         pv.status
  from public.providers pv
  where pv.provider_type = 'manufacturer'
    and pv.status = 'active'
    and pv.deleted_at is null
    and (
      public.is_admin()
      or exists (
        select 1
        from public.provider_delivery_areas d
        where d.provider_id = pv.id
          and (
            d.area_id = v_area
            or (d.area_id is null and d.city_id = v_city)
            or (d.city_id is null and d.governorate_id = v_gov)
          )
      )
    )
    and (
      v_search is null
      or strpos(public.medsupply_canon(pv.name), v_search) > 0
    )
  order by pv.name, pv.id
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.list_eligible_manufacturers(text, integer, integer) from public, anon;
grant execute on function public.list_eligible_manufacturers(text, integer, integer) to authenticated;

commit;
