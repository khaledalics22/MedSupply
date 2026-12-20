-- MedSupply Pharmacist category read RPCs.
-- No tables, columns, indexes, enums, RLS policies, or existing RPCs are changed.

begin;

create or replace function public.list_product_categories()
returns table (
  category text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_area text;
  v_city text;
  v_gov text;
begin
  if not (public.is_admin() or public.is_approved_pharmacist()) then
    raise exception 'Approved Pharmacist or Admin access required' using errcode = '42501';
  end if;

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
  with eligible_category_counts as (
    select public.medsupply_canon(pr.category) as canonical_category,
           min(pr.category) as category,
           count(*) as eligible_offer_count
    from public.product_offers o
    join public.products pr on pr.id = o.product_id
    join public.providers pv on pv.id = o.provider_id
    where pr.category is not null
      and btrim(pr.category) <> ''
      and o.is_available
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
    group by public.medsupply_canon(pr.category)
    having public.medsupply_canon(pr.category) <> ''
  )
  select ecc.category
  from eligible_category_counts ecc
  order by ecc.eligible_offer_count desc,
           ecc.canonical_category,
           ecc.category;
end;
$$;

create or replace function public.list_category_eligible_offers(
  p_category text,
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
  v_category text;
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

  if p_category is null or btrim(p_category) = '' then
    raise exception 'Category is required' using errcode = '22023';
  end if;
  if length(p_category) > 100 then
    raise exception 'Category is too long' using errcode = '22023';
  end if;
  v_category := public.medsupply_canon(p_category);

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
  where public.medsupply_canon(coalesce(pr.category, '')) = v_category
    and o.is_available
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
  order by pr.name, pr.strength, pv.name, pv.id, o.provider_id, o.product_id
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.list_product_categories() from public, anon;
revoke all on function public.list_category_eligible_offers(text, integer, integer) from public, anon;
grant execute on function public.list_product_categories() to authenticated;
grant execute on function public.list_category_eligible_offers(text, integer, integer) to authenticated;

commit;
