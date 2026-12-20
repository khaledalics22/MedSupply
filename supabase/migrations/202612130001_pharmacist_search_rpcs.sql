-- MedSupply Pharmacist Search RPCs.
-- Adds RPC-only catalog, broad offer, and Level 1 alternative search.
-- No tables, columns, indexes, enums, RLS policies, or existing RPCs are changed.
-- Pagination offset limit: p_offset must be at most 100000; negative offsets remain normalized to zero.

begin;

create or replace function public.search_catalog_products(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  arabic_name text,
  description text,
  dosage text,
  strength text,
  package_size text,
  barcode text,
  uses text,
  certification text,
  category text,
  active_ingredient_ids uuid[],
  active_ingredient_names text[],
  available_offer_count bigint,
  available_offers jsonb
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

  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;

  if p_search is not null and length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;
  v_search := nullif(public.medsupply_canon(coalesce(p_search, '')), '');

  if public.is_approved_pharmacist() then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  with searched as (
    select pr.*
    from public.products pr
    where v_search is null
      or strpos(public.medsupply_canon(pr.name), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.arabic_name, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.barcode, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.dosage, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.strength, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.package_size, '')), v_search) > 0
      or exists (
        select 1
        from unnest(pr.active_ingredient_ids) as ingredient_id(id)
        join public.active_ingredients ai on ai.id = ingredient_id.id
        where strpos(public.medsupply_canon(ai.name), v_search) > 0
      )
  ),
  ingredient_names as (
    select pr.id,
           array_agg(ai.name order by ai.name) filter (where ai.id is not null) as names
    from searched pr
    left join lateral unnest(pr.active_ingredient_ids) as ingredient_id(id) on true
    left join public.active_ingredients ai on ai.id = ingredient_id.id
    group by pr.id
  ),
  offer_data as (
    select pr.id as product_id,
           count(pv.id) as offer_count,
           coalesce(jsonb_agg(jsonb_build_object(
             'provider_id', pv.id,
             'provider_name', pv.name,
             'provider_type', pv.provider_type,
             'consumer_price', o.consumer_price,
             'discount_percentage', o.discount_percentage,
             'pharmacist_price', o.pharmacist_price,
             'stock_quantity', o.stock_quantity,
             'is_available', o.is_available
           ) order by pv.name, pv.id) filter (where pv.id is not null), '[]'::jsonb) as offers
    from searched pr
    left join public.product_offers o
      on o.product_id = pr.id
     and o.is_available
     and o.stock_quantity > 0
    left join public.providers pv
      on pv.id = o.provider_id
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
    group by pr.id
  )
  select pr.id,
         pr.name,
         pr.arabic_name,
         pr.description,
         pr.dosage,
         pr.strength,
         pr.package_size,
         pr.barcode,
         pr.uses,
         pr.certification,
         pr.category,
         pr.active_ingredient_ids,
         coalesce(in_names.names, array[]::text[]) as active_ingredient_names,
         coalesce(od.offer_count, 0) as available_offer_count,
         coalesce(od.offers, '[]'::jsonb) as available_offers
  from searched pr
  left join ingredient_names in_names on in_names.id = pr.id
  left join offer_data od on od.product_id = pr.id
  order by pr.name, pr.id
  limit v_limit offset v_offset;
end;
$$;

create or replace function public.search_eligible_offers(
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  provider_id uuid,
  provider_name text,
  provider_type public.provider_type,
  product_id uuid,
  product_name text,
  arabic_name text,
  strength text,
  dosage text,
  package_size text,
  barcode text,
  description text,
  uses text,
  certification text,
  category text,
  active_ingredient_ids uuid[],
  active_ingredient_names text[],
  consumer_price numeric,
  discount_percentage numeric,
  pharmacist_price numeric,
  stock_quantity integer,
  is_available boolean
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

  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;

  if p_search is not null and length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;
  v_search := nullif(public.medsupply_canon(coalesce(p_search, '')), '');

  if public.is_approved_pharmacist() then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  select o.provider_id,
         pv.name,
         pv.provider_type,
         o.product_id,
         pr.name,
         pr.arabic_name,
         pr.strength,
         pr.dosage,
         pr.package_size,
         pr.barcode,
         pr.description,
         pr.uses,
         pr.certification,
         pr.category,
         pr.active_ingredient_ids,
         coalesce((
           select array_agg(ai.name order by ai.name)
           from unnest(pr.active_ingredient_ids) as ingredient_id(id)
           join public.active_ingredients ai on ai.id = ingredient_id.id
         ), array[]::text[]) as active_ingredient_names,
         o.consumer_price,
         o.discount_percentage,
         o.pharmacist_price,
         o.stock_quantity,
         o.is_available
  from public.product_offers o
  join public.providers pv on pv.id = o.provider_id
  join public.products pr on pr.id = o.product_id
  where o.is_available
    and o.stock_quantity > 0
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
      or strpos(public.medsupply_canon(pr.name), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.arabic_name, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.barcode, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.dosage, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.strength, '')), v_search) > 0
      or strpos(public.medsupply_canon(coalesce(pr.package_size, '')), v_search) > 0
      or strpos(public.medsupply_canon(pv.name), v_search) > 0
      or exists (
        select 1
        from unnest(pr.active_ingredient_ids) as ingredient_id(id)
        join public.active_ingredients ai on ai.id = ingredient_id.id
        where strpos(public.medsupply_canon(ai.name), v_search) > 0
      )
    )
  order by pr.name, pr.strength, pv.name, pv.id, pr.id
  limit v_limit offset v_offset;
end;
$$;

create or replace function public.search_product_alternatives(
  p_source_product_id uuid,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  match_level integer,
  id uuid,
  name text,
  arabic_name text,
  description text,
  dosage text,
  strength text,
  package_size text,
  barcode text,
  uses text,
  certification text,
  category text,
  active_ingredient_ids uuid[],
  active_ingredient_names text[],
  available_offer_count bigint,
  available_offers jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_source public.products%rowtype;
  v_area text;
  v_city text;
  v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then
    raise exception 'Approved Pharmacist or Admin access required' using errcode = '42501';
  end if;

  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;

  if p_source_product_id is null then
    raise exception 'Source product ID is required' using errcode = '22023';
  end if;

  select * into v_source
  from public.products pr
  where pr.id = p_source_product_id;

  if not found
    or cardinality(v_source.active_ingredient_ids) = 0
    or v_source.strength is null
    or nullif(public.medsupply_canon(coalesce(v_source.strength, '')), '') is null
  then
    return;
  end if;

  if public.is_approved_pharmacist() then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  with candidates as (
    select pr.*
    from public.products pr
    where pr.id <> v_source.id
      and cardinality(pr.active_ingredient_ids) > 0
      and pr.active_ingredient_ids @> v_source.active_ingredient_ids
      and v_source.active_ingredient_ids @> pr.active_ingredient_ids
      and pr.strength is not null
      and nullif(public.medsupply_canon(coalesce(pr.strength, '')), '') is not null
      and public.medsupply_canon(coalesce(pr.strength, '')) = public.medsupply_canon(coalesce(v_source.strength, ''))
      and (
        nullif(public.medsupply_canon(coalesce(pr.dosage, '')), '') is null
        or nullif(public.medsupply_canon(coalesce(v_source.dosage, '')), '') is null
        or public.medsupply_canon(pr.dosage) = public.medsupply_canon(v_source.dosage)
      )
  ),
  ingredient_names as (
    select pr.id,
           array_agg(ai.name order by ai.name) filter (where ai.id is not null) as names
    from candidates pr
    left join lateral unnest(pr.active_ingredient_ids) as ingredient_id(id) on true
    left join public.active_ingredients ai on ai.id = ingredient_id.id
    group by pr.id
  ),
  offer_data as (
    select pr.id as product_id,
           count(pv.id) as offer_count,
           coalesce(jsonb_agg(jsonb_build_object(
             'provider_id', pv.id,
             'provider_name', pv.name,
             'provider_type', pv.provider_type,
             'consumer_price', o.consumer_price,
             'discount_percentage', o.discount_percentage,
             'pharmacist_price', o.pharmacist_price,
             'stock_quantity', o.stock_quantity,
             'is_available', o.is_available
           ) order by pv.name, pv.id) filter (where pv.id is not null), '[]'::jsonb) as offers
    from candidates pr
    left join public.product_offers o
      on o.product_id = pr.id
     and o.is_available
     and o.stock_quantity > 0
    left join public.providers pv
      on pv.id = o.provider_id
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
    group by pr.id
  )
  select 1 as match_level,
         pr.id,
         pr.name,
         pr.arabic_name,
         pr.description,
         pr.dosage,
         pr.strength,
         pr.package_size,
         pr.barcode,
         pr.uses,
         pr.certification,
         pr.category,
         pr.active_ingredient_ids,
         coalesce(in_names.names, array[]::text[]) as active_ingredient_names,
         coalesce(od.offer_count, 0) as available_offer_count,
         coalesce(od.offers, '[]'::jsonb) as available_offers
  from candidates pr
  left join ingredient_names in_names on in_names.id = pr.id
  left join offer_data od on od.product_id = pr.id
  order by pr.name, pr.strength, pr.package_size, pr.id
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.search_catalog_products(text, integer, integer) from public, anon;
revoke all on function public.search_eligible_offers(text, integer, integer) from public, anon;
revoke all on function public.search_product_alternatives(uuid, integer, integer) from public, anon;
grant execute on function public.search_catalog_products(text, integer, integer) to authenticated;
grant execute on function public.search_eligible_offers(text, integer, integer) to authenticated;
grant execute on function public.search_product_alternatives(uuid, integer, integer) to authenticated;

commit;
