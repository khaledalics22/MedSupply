-- MedSupply reusable PostgreSQL search engine.
-- Trigger-maintained normalized search columns, indexed candidate retrieval, and ranked
-- Admin/Pharmacist search RPCs. Source work only: NOT applied to any database.
--
-- Ranking (relevance, higher is better):
--   100 exact name / Arabic name      80 name prefix        70 word-start in name
--    60 substring in name             45 every query token matches a word prefix anywhere
--    40 substring anywhere in text    <20 fuzzy (word-similarity)      +5 name match that also matches other fields
--   Provider matches score 0.6 x the same scale; offer relevance = greatest(product, provider) (+5 when both match).
-- Ordering: search active + default sort -> relevance, then name; explicit sort -> that sort first, relevance second;
--   no search -> name. Ties always end on stable ids.
-- Short queries (fewer than 3 normalized characters) never use trigram/fuzzy matching or the full-text index.
--   Candidates are the COMPLETE set of name / Arabic-name / provider-name prefix matches (C-collation btree
--   indexes), then filtering, ranking, sorting, counting and pagination run as for long queries, so total_count is
--   exact. If a prefix matches more than 2000 products, 200 providers or 20000 offers the RPC raises SQLSTATE 54000
--   'SEARCH_QUERY_TOO_BROAD' instead of truncating; the app shows a 'type more characters' message.
--   Admin offers default sort 'updated' (updated_at desc) applies when no explicit sort is selected.

begin;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_trgm') then
    if exists (select 1 from pg_namespace where nspname = 'extensions') then
      create extension pg_trgm with schema extensions;
    else
      create extension pg_trgm;
    end if;
  end if;
  if not exists (
    select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_trgm' and n.nspname in ('extensions', 'public')
  ) then
    raise exception 'pg_trgm must be installed in schema extensions or public';
  end if;
end $$;

-- Arabic: Alef variants -> Alef, Waw/Yeh hamza forms, Alef maqsura -> Yeh, Teh marbuta -> Heh,
-- tashkeel and tatweel removed, Arabic-Indic digits -> ASCII. Punctuation (ASCII and Arabic) -> space.
create or replace function public.medsupply_search_normalize(p_value text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(
    regexp_replace(
      translate(
        translate(
          translate(
            normalize(p_value, NFKC),
            '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹أإآٱؤئىة',
            '01234567890123456789ااااوييه'
          ),
          -- tatweel and tashkeel (U+064B-U+065F, U+0670, U+06D6-U+06DC, U+06DF-U+06E4, U+06E7-U+06E8, U+06EA-U+06ED) are deleted
          U&'\0640\064B\064C\064D\064E\064F\0650\0651\0652\0653\0654\0655\0656\0657\0658\0659\065A\065B\065C\065D\065E\065F\0670\06D6\06D7\06D8\06D9\06DA\06DB\06DC\06DF\06E0\06E1\06E2\06E3\06E4\06E7\06E8\06EA\06EB\06EC\06ED',
          ''
        ),
        -- Arabic comma, semicolon, question mark, percent/decimal/thousands/star signs, full stop -> space
        U&'\060C\061B\061F\066A\066B\066C\066D\06D4',
        '        '
      ),
      '[!-/:-@[-`{-~]+', ' ', 'g'),
    '\s+', ' ', 'g'
  )))
$$;

-- Builds an AND-ed word-prefix tsquery from an already normalized query.
create or replace function public.medsupply_search_prefix_tsquery(p_query text)
returns tsquery
language sql
stable
parallel safe
set search_path = ''
as $$
  select case
    when nullif(btrim(p_query), '') is null then null::tsquery
    else to_tsquery('simple', (
      select string_agg(quote_literal(tok) || ':*', ' & ')
      from regexp_split_to_table(btrim(p_query), '\s+') as tok
    ))
  end
$$;

create or replace function public.medsupply_search_field_score(p_field text, p_query text)
returns double precision
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when p_field is null or p_query is null or p_field = '' then 0.0::double precision
    when p_field = p_query then 100.0::double precision
    when p_field like p_query || '%' then 80.0::double precision
    when p_field like '% ' || p_query || '%' then 70.0::double precision
    when p_field like '%' || p_query || '%' then 60.0::double precision
    else 0.0::double precision
  end
$$;

create or replace function public.medsupply_product_search_score(
  p_name text, p_arabic text, p_other text, p_text text, p_query text, p_tokens boolean
)
returns double precision
language sql
immutable
parallel safe
set search_path = pg_catalog, extensions, public
as $$
  select greatest(
           f.name_score,
           case when p_tokens then 45.0::double precision else 0.0::double precision end,
           case when p_text like '%' || p_query || '%' then 40.0::double precision else 0.0::double precision end,
           case when char_length(p_query) >= 3
                then 19.0::double precision * word_similarity(p_query, p_text)::double precision
                else 0.0::double precision end
         )
         + case when f.name_score > 0 and public.medsupply_search_field_score(p_other, p_query) > 0
                then 5.0::double precision else 0.0::double precision end
  from (
    select greatest(
      public.medsupply_search_field_score(p_name, p_query),
      public.medsupply_search_field_score(p_arabic, p_query)
    ) as name_score
  ) f
$$;

create or replace function public.medsupply_provider_search_score(
  p_name text, p_text text, p_query text, p_tokens boolean
)
returns double precision
language sql
immutable
parallel safe
set search_path = pg_catalog, extensions, public
as $$
  select 0.6::double precision * greatest(
    public.medsupply_search_field_score(p_name, p_query),
    case when p_tokens then 45.0::double precision else 0.0::double precision end,
    case when p_text like '%' || p_query || '%' then 40.0::double precision else 0.0::double precision end,
    case when char_length(p_query) >= 3
         then 19.0::double precision * word_similarity(p_query, p_text)::double precision
         else 0.0::double precision end
  )
$$;

-- Normalized search columns are plain columns maintained by BEFORE triggers on every insert/update,
-- so they cannot drift from their source columns (generated columns cannot be used: concat_ws is not immutable).
alter table public.products
  add column if not exists search_name text not null default '',
  add column if not exists search_arabic_name text not null default '',
  add column if not exists search_strength text not null default '',
  add column if not exists search_dosage text not null default '',
  add column if not exists search_package_size text not null default '',
  add column if not exists search_barcode text not null default '',
  add column if not exists search_uses text not null default '',
  add column if not exists search_category text not null default '',
  add column if not exists search_description text not null default '',
  add column if not exists search_other text not null default '',
  add column if not exists search_text text not null default '',
  add column if not exists search_vector tsvector not null default ''::tsvector;

alter table public.providers
  add column if not exists search_name text not null default '',
  add column if not exists search_provider_type text not null default '',
  add column if not exists search_text text not null default '',
  add column if not exists search_vector tsvector not null default ''::tsvector;

create or replace function public.medsupply_products_set_search_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_name := public.medsupply_search_normalize(coalesce(new.name, ''));
  new.search_arabic_name := public.medsupply_search_normalize(coalesce(new.arabic_name, ''));
  new.search_strength := public.medsupply_search_normalize(coalesce(new.strength, ''));
  new.search_dosage := public.medsupply_search_normalize(coalesce(new.dosage, ''));
  new.search_package_size := public.medsupply_search_normalize(coalesce(new.package_size, ''));
  new.search_barcode := public.medsupply_search_normalize(coalesce(new.barcode, ''));
  new.search_uses := public.medsupply_search_normalize(coalesce(new.uses, ''));
  new.search_category := public.medsupply_search_normalize(coalesce(new.category, ''));
  new.search_description := public.medsupply_search_normalize(coalesce(new.description, ''));
  new.search_other := public.medsupply_search_normalize(
    concat_ws(' ', new.search_strength, new.search_dosage, new.search_package_size,
              new.search_barcode, new.search_uses, new.search_category, new.search_description)
  );
  new.search_text := btrim(concat_ws(' ', new.search_name, new.search_arabic_name, new.search_other));
  new.search_vector := to_tsvector('simple', new.search_text);
  return new;
end;
$$;

create or replace function public.medsupply_providers_set_search_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_name := public.medsupply_search_normalize(coalesce(new.name, ''));
  new.search_provider_type := public.medsupply_search_normalize(coalesce(new.provider_type::text, ''));
  new.search_text := btrim(concat_ws(' ', new.search_name, new.search_provider_type));
  new.search_vector := to_tsvector('simple', new.search_text);
  return new;
end;
$$;

drop trigger if exists products_set_search_fields on public.products;
create trigger products_set_search_fields
  before insert or update on public.products
  for each row execute function public.medsupply_products_set_search_fields();

drop trigger if exists providers_set_search_fields on public.providers;
create trigger providers_set_search_fields
  before insert or update on public.providers
  for each row execute function public.medsupply_providers_set_search_fields();

-- Targeted backfill: refresh inconsistent search fields without changing business source columns.
-- The project schema snapshot verifies these exact timestamp trigger names. They are disabled only
-- around the backfill and restored before commit; no unrelated triggers are disabled.
alter table public.products disable trigger products_set_updated_at;
alter table public.providers disable trigger providers_set_updated_at;

update public.products p
set search_name = p.search_name
where p.search_name is distinct from public.medsupply_search_normalize(coalesce(p.name, ''))
   or p.search_arabic_name is distinct from public.medsupply_search_normalize(coalesce(p.arabic_name, ''))
   or p.search_strength is distinct from public.medsupply_search_normalize(coalesce(p.strength, ''))
   or p.search_dosage is distinct from public.medsupply_search_normalize(coalesce(p.dosage, ''))
   or p.search_package_size is distinct from public.medsupply_search_normalize(coalesce(p.package_size, ''))
   or p.search_barcode is distinct from public.medsupply_search_normalize(coalesce(p.barcode, ''))
   or p.search_uses is distinct from public.medsupply_search_normalize(coalesce(p.uses, ''))
   or p.search_category is distinct from public.medsupply_search_normalize(coalesce(p.category, ''))
   or p.search_description is distinct from public.medsupply_search_normalize(coalesce(p.description, ''));

update public.providers p
set search_name = p.search_name
where p.search_name is distinct from public.medsupply_search_normalize(coalesce(p.name, ''))
   or p.search_provider_type is distinct from public.medsupply_search_normalize(coalesce(p.provider_type::text, ''));

alter table public.products enable trigger products_set_updated_at;
alter table public.providers enable trigger providers_set_updated_at;

do $$
declare
  v_schema text;
begin
  select n.nspname into v_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';
  execute format('create index if not exists products_search_text_trgm_idx on public.products using gin (search_text %I.gin_trgm_ops)', v_schema);
  execute format('create index if not exists providers_search_text_trgm_idx on public.providers using gin (search_text %I.gin_trgm_ops)', v_schema);
end $$;
create index if not exists products_search_vector_idx
  on public.products using gin (search_vector);
create index if not exists providers_search_vector_idx
  on public.providers using gin (search_vector);
-- C-collation, two-character expression B-trees serve only 1- and 2-character short prefixes.
-- Recreate existing same-named indexes so reruns replace full-text B-tree expressions safely.
drop index if exists public.products_search_name_c_idx;
drop index if exists public.products_search_arabic_name_c_idx;
drop index if exists public.providers_search_name_c_idx;
drop index if exists public.providers_search_provider_type_c_idx;
drop index if exists public.products_search_strength_c_idx;
drop index if exists public.products_search_dosage_c_idx;
drop index if exists public.products_search_package_size_c_idx;
drop index if exists public.products_search_barcode_c_idx;
drop index if exists public.products_search_uses_c_idx;
drop index if exists public.products_search_category_c_idx;
drop index if exists public.products_search_description_c_idx;

create index products_search_name_c_idx
  on public.products ((left(search_name, 2) collate "C"), id);
create index products_search_arabic_name_c_idx
  on public.products ((left(search_arabic_name, 2) collate "C"), id);
create index providers_search_name_c_idx
  on public.providers ((left(search_name, 2) collate "C"), id);
create index providers_search_provider_type_c_idx
  on public.providers ((left(search_provider_type, 2) collate "C"), id);
create index products_search_strength_c_idx
  on public.products ((left(search_strength, 2) collate "C"), id);
create index products_search_dosage_c_idx
  on public.products ((left(search_dosage, 2) collate "C"), id);
create index products_search_package_size_c_idx
  on public.products ((left(search_package_size, 2) collate "C"), id);
create index products_search_barcode_c_idx
  on public.products ((left(search_barcode, 2) collate "C"), id);
create index products_search_uses_c_idx
  on public.products ((left(search_uses, 2) collate "C"), id);
create index products_search_category_c_idx
  on public.products ((left(search_category, 2) collate "C"), id);
create index products_search_description_c_idx
  on public.products ((left(search_description, 2) collate "C"), id);
-- product_offers already has (provider_id, product_id) as primary key and a product_id index.

-- Complete candidate sets for short queries. Never truncated: when a prefix matches more than p_cap rows the
-- helper raises SQLSTATE 54000 'SEARCH_QUERY_TOO_BROAD' so callers can ask for more characters instead of
-- silently dropping better matches. Custom plans let the btree prefix indexes be used.
create or replace function public.medsupply_search_short_product_ids(p_query text, p_cap integer)
returns uuid[]
language plpgsql
stable
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(distinct x.pid), array[]::uuid[]) into v_ids
  from (
    (select pr.id as pid from public.products pr where (left(pr.search_name, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_arabic_name, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_strength, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_dosage, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_package_size, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_barcode, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_uses, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_category, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pr.id as pid from public.products pr where (left(pr.search_description, 2) collate "C") like p_query || '%' limit p_cap + 1)
  ) x;
  if cardinality(v_ids) > p_cap then
    raise exception 'SEARCH_QUERY_TOO_BROAD' using errcode = '54000';
  end if;
  return v_ids;
end;
$$;

create or replace function public.medsupply_search_short_provider_ids(p_query text, p_cap integer)
returns uuid[]
language plpgsql
stable
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(distinct x.pid), array[]::uuid[]) into v_ids
  from (
    (select pv.id as pid from public.providers pv
      where pv.deleted_at is null
        and (left(pv.search_name, 2) collate "C") like p_query || '%' limit p_cap + 1)
    union all
    (select pv.id as pid from public.providers pv
      where pv.deleted_at is null
        and (left(pv.search_provider_type, 2) collate "C") like p_query || '%' limit p_cap + 1)
  ) x;
  if cardinality(v_ids) > p_cap then
    raise exception 'SEARCH_QUERY_TOO_BROAD' using errcode = '54000';
  end if;
  return v_ids;
end;
$$;

-- Ranked central-catalog search for Pharmacist and Admin callers.
drop function if exists public.search_catalog_products(text, integer, integer);
create function public.search_catalog_products(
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
  available_offers jsonb,
  relevance double precision,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions, public
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_search text;
  v_tsq tsquery;
  v_trgm boolean;
  v_short boolean;
  v_sp uuid[];
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_is_admin boolean := public.is_admin();
  v_area text;
  v_city text;
  v_gov text;
begin
  if not (v_is_admin or public.is_approved_pharmacist()) then
    raise exception 'Approved Pharmacist or Admin access required' using errcode = '42501';
  end if;
  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;
  if p_search is not null and char_length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;

  v_search := nullif(public.medsupply_search_normalize(coalesce(p_search, '')), '');
  if v_search is null and nullif(btrim(coalesce(p_search, '')), '') is not null then
    return;
  end if;
  v_tsq := public.medsupply_search_prefix_tsquery(v_search);
  v_trgm := v_search is not null and char_length(v_search) >= 3;
  v_short := v_search is not null and char_length(v_search) < 3;
  if v_short then
    v_sp := public.medsupply_search_short_product_ids(v_search, 2000);
  end if;

  if not v_is_admin then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  with cand as (
    select unnest(v_sp) as id where v_short
    union all
    select pr.id
    from public.products pr
    where not v_short
      and (v_search is null
           or pr.search_vector @@ v_tsq
           or (v_trgm and (pr.search_text like '%' || v_search || '%' or v_search <% pr.search_text)))
  ),
  scored as (
    select pr.id as product_id,
           pr.name as product_name,
           case when v_search is null then 0.0::double precision
                else public.medsupply_product_search_score(
                       pr.search_name, pr.search_arabic_name, pr.search_other, pr.search_text,
                       v_search, pr.search_vector @@ v_tsq)
           end as score
    from cand c
    join public.products pr on pr.id = c.id
  ),
  ranked as (
    select s.product_id,
           s.score,
           count(*) over () as total_count,
           row_number() over (order by s.score desc, s.product_name, s.product_id) as rn
    from scored s
  ),
  page as (
    select r.product_id, r.score, r.total_count, r.rn
    from ranked r
    where r.rn > v_offset and r.rn <= v_offset + v_limit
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
         coalesce((
           select array_agg(ai.name order by ai.name)
           from unnest(pr.active_ingredient_ids) as ing(id)
           join public.active_ingredients ai on ai.id = ing.id
         ), array[]::text[]),
         coalesce(od.offer_count, 0::bigint),
         coalesce(od.offers, '[]'::jsonb),
         pg.score,
         pg.total_count
  from page pg
  join public.products pr on pr.id = pg.product_id
  left join lateral (
    select count(*) as offer_count,
           jsonb_agg(jsonb_build_object(
             'provider_id', pv.id,
             'provider_name', pv.name,
             'provider_type', pv.provider_type,
             'consumer_price', o.consumer_price,
             'discount_percentage', o.discount_percentage,
             'pharmacist_price', o.pharmacist_price,
             'stock_quantity', o.stock_quantity,
             'is_available', o.is_available
           ) order by pv.name, pv.id) as offers
    from public.product_offers o
    join public.providers pv on pv.id = o.provider_id
    where o.product_id = pr.id
      and o.is_available
      and (o.stock_quantity is null or o.stock_quantity > 0)
      and pv.status = 'active' and pv.deleted_at is null
      and (
        v_is_admin
        or exists (
          select 1 from public.provider_delivery_areas d
          where d.provider_id = pv.id and (
            d.area_id = v_area
            or (d.area_id is null and d.city_id = v_city)
            or (d.city_id is null and d.governorate_id = v_gov)
          )
        )
      )
  ) od on true
  order by pg.rn;
end;
$$;

-- Ranked eligible-offer search for Pharmacist and Admin callers. One row per (provider, product) offer.
drop function if exists public.search_eligible_offers(text, integer, integer);
create function public.search_eligible_offers(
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
  is_available boolean,
  relevance double precision,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions, public
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_search text;
  v_tsq tsquery;
  v_trgm boolean;
  v_short boolean;
  v_sp uuid[];
  v_sv uuid[];
  v_n bigint;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_is_admin boolean := public.is_admin();
  v_area text;
  v_city text;
  v_gov text;
begin
  if not (v_is_admin or public.is_approved_pharmacist()) then
    raise exception 'Approved Pharmacist or Admin access required' using errcode = '42501';
  end if;
  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;
  if p_search is not null and char_length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;

  v_search := nullif(public.medsupply_search_normalize(coalesce(p_search, '')), '');
  if v_search is null and nullif(btrim(coalesce(p_search, '')), '') is not null then
    return;
  end if;
  v_tsq := public.medsupply_search_prefix_tsquery(v_search);
  v_trgm := v_search is not null and char_length(v_search) >= 3;
  v_short := v_search is not null and char_length(v_search) < 3;
  if v_short then
    v_sp := public.medsupply_search_short_product_ids(v_search, 2000);
    v_sv := public.medsupply_search_short_provider_ids(v_search, 200);
    select count(*) into v_n from (
      select 1 from public.product_offers o
      where o.product_id = any(v_sp) or o.provider_id = any(v_sv)
      limit 20001
    ) t;
    if v_n > 20000 then
      raise exception 'SEARCH_QUERY_TOO_BROAD' using errcode = '54000';
    end if;
  end if;

  if not v_is_admin then
    select p.area_id into v_area
    from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'pharmacist' and p.account_status = 'approved';

    select g.city_id, g.governorate_id into v_city, v_gov
    from public.medsupply_geo_area_path(v_area) g
    where g.is_usable;
  end if;

  return query
  with mp as (
    select pr.id
    from public.products pr
    where v_search is not null and not v_short
      and (pr.search_vector @@ v_tsq
           or (v_trgm and (pr.search_text like '%' || v_search || '%' or v_search <% pr.search_text)))
  ),
  mv as (
    select pv.id
    from public.providers pv
    where v_search is not null and not v_short and pv.deleted_at is null
      and (pv.search_vector @@ v_tsq
           or (v_trgm and (pv.search_text like '%' || v_search || '%' or v_search <% pv.search_text)))
  ),
  matched as (
    select o.provider_id, o.product_id from public.product_offers o where v_search is null
    union
    select o.provider_id, o.product_id from public.product_offers o where o.product_id in (select mp.id from mp)
    union
    select o.provider_id, o.product_id from public.product_offers o where o.provider_id in (select mv.id from mv)
    union
    select o.provider_id, o.product_id from public.product_offers o
    where v_short and (o.product_id = any(v_sp) or o.provider_id = any(v_sv))
  ),
  base as (
    select o.provider_id, o.product_id, o.consumer_price, o.discount_percentage, o.pharmacist_price,
           o.stock_quantity, o.is_available,
           pv.name as provider_name, pv.provider_type,
           pr.name as product_name,
           case when v_search is null then 0.0::double precision
                else public.medsupply_product_search_score(
                       pr.search_name, pr.search_arabic_name, pr.search_other, pr.search_text,
                       v_search, pr.search_vector @@ v_tsq)
           end as product_score,
           case when v_search is null then 0.0::double precision
                else public.medsupply_provider_search_score(
                       pv.search_name, pv.search_text, v_search, pv.search_vector @@ v_tsq)
           end as provider_score
    from matched m
    join public.product_offers o on o.provider_id = m.provider_id and o.product_id = m.product_id
    join public.products pr on pr.id = o.product_id
    join public.providers pv on pv.id = o.provider_id
    where pv.status = 'active' and pv.deleted_at is null
      and o.is_available
      and (o.stock_quantity is null or o.stock_quantity > 0)
      and (
        v_is_admin
        or exists (
          select 1 from public.provider_delivery_areas d
          where d.provider_id = pv.id and (
            d.area_id = v_area
            or (d.area_id is null and d.city_id = v_city)
            or (d.city_id is null and d.governorate_id = v_gov)
          )
        )
      )
  ),
  scored as (
    select b.*,
           greatest(b.product_score, b.provider_score)
             + case when b.product_score >= 40 and b.provider_score >= 24 then 5.0::double precision else 0.0::double precision end as score
    from base b
  ),
  ranked as (
    select s.*,
           count(*) over () as total_count,
           row_number() over (
             order by s.score desc, s.product_name, s.provider_name, s.provider_id, s.product_id
           ) as rn
    from scored s
  )
  select r.provider_id,
         r.provider_name,
         r.provider_type,
         r.product_id,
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
           from unnest(pr.active_ingredient_ids) as ing(id)
           join public.active_ingredients ai on ai.id = ing.id
         ), array[]::text[]),
         r.consumer_price,
         r.discount_percentage,
         r.pharmacist_price,
         r.stock_quantity,
         r.is_available,
         r.score,
         r.total_count
  from ranked r
  join public.products pr on pr.id = r.product_id
  where r.rn > v_offset and r.rn <= v_offset + v_limit
  order by r.rn;
end;
$$;

-- Admin central-catalog search. Every catalog product is returned once; offer filters are EXISTS filters
-- evaluated against a single offer, using the same stock statuses as the app's getStockStatus().
drop function if exists public.search_admin_catalog_products(text, text, text, text, text, text, boolean, integer, integer);
create function public.search_admin_catalog_products(
  p_search text default null,
  p_category text default null,
  p_provider_type text default null,
  p_stock text default null,
  p_availability text default null,
  p_sort text default 'name',
  p_sort_explicit boolean default false,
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
  image_url text,
  relevance double precision,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions, public
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_search text;
  v_tsq tsquery;
  v_trgm boolean;
  v_short boolean;
  v_sp uuid[];
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_category text := nullif(nullif(p_category, 'all'), '');
  v_type text := nullif(nullif(p_provider_type, 'all'), '');
  v_stock text := nullif(nullif(p_stock, 'all'), '');
  v_avail text := nullif(nullif(p_availability, 'all'), '');
  v_sort text := coalesce(p_sort, 'name');
  v_sort_explicit boolean := coalesce(p_sort_explicit, false);
  v_offer_filtered boolean;
  v_offer_sort boolean;
begin
  perform public.medsupply_require_admin();
  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;
  if p_search is not null and char_length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;

  v_search := nullif(public.medsupply_search_normalize(coalesce(p_search, '')), '');
  if v_search is null and nullif(btrim(coalesce(p_search, '')), '') is not null then
    return;
  end if;
  v_tsq := public.medsupply_search_prefix_tsquery(v_search);
  v_trgm := v_search is not null and char_length(v_search) >= 3;
  v_short := v_search is not null and char_length(v_search) < 3;
  if v_short then
    v_sp := public.medsupply_search_short_product_ids(v_search, 2000);
  end if;
  v_offer_filtered := v_type is not null or v_stock is not null or v_avail is not null;
  v_offer_sort := v_sort in ('priceAsc', 'priceDesc', 'discount', 'stockAsc', 'stockDesc');

  return query
  with cand as (
    select unnest(v_sp) as id where v_short
    union all
    select pr.id
    from public.products pr
    where not v_short
      and (v_search is null
           or pr.search_vector @@ v_tsq
           or (v_trgm and (pr.search_text like '%' || v_search || '%' or v_search <% pr.search_text)))
  ),
  scored as (
    select pr.id as product_id,
           pr.name as product_name,
           pr.updated_at as updated_at,
           case when v_search is null then 0.0::double precision
                else public.medsupply_product_search_score(
                       pr.search_name, pr.search_arabic_name, pr.search_other, pr.search_text,
                       v_search, pr.search_vector @@ v_tsq)
           end as score,
           agg.min_price, agg.max_price, agg.max_discount, agg.min_stock, agg.max_stock
    from cand c
    join public.products pr on pr.id = c.id
    left join lateral (
      select min(o.pharmacist_price) as min_price,
             max(o.pharmacist_price) as max_price,
             max(o.discount_percentage) as max_discount,
             min(o.stock_quantity) as min_stock,
             max(o.stock_quantity) as max_stock
      from public.product_offers o
      join public.providers pv on pv.id = o.provider_id
      where v_offer_sort
        and o.product_id = pr.id
        and pv.deleted_at is null
        and (v_type is null or pv.provider_type::text = v_type)
        and (v_avail is null
             or (v_avail = 'active' and o.is_available)
             or (v_avail = 'inactive' and not o.is_available))
        and (v_stock is null
             or (v_stock = 'available' and (o.stock_quantity is null or o.stock_quantity > 5))
             or (v_stock = 'low_stock' and o.stock_quantity between 1 and 5)
             or (v_stock = 'out_of_stock' and o.stock_quantity = 0))
    ) agg on true
    where (v_category is null or pr.category = v_category)
      and (not v_offer_filtered or exists (
        select 1
        from public.product_offers o
        join public.providers pv on pv.id = o.provider_id
        where o.product_id = pr.id
          and pv.deleted_at is null
          and (v_type is null or pv.provider_type::text = v_type)
          and (v_avail is null
               or (v_avail = 'active' and o.is_available)
               or (v_avail = 'inactive' and not o.is_available))
          and (v_stock is null
               or (v_stock = 'available' and (o.stock_quantity is null or o.stock_quantity > 5))
               or (v_stock = 'low_stock' and o.stock_quantity between 1 and 5)
               or (v_stock = 'out_of_stock' and o.stock_quantity = 0))
      ))
  ),
  ranked as (
    select s.*,
           count(*) over () as total_count,
           row_number() over (
             order by
               case when v_search is null and not v_sort_explicit then s.product_name end asc,
               case when v_search is not null and not v_sort_explicit then s.score end desc,
               case when v_sort_explicit and v_sort = 'name' then s.product_name end asc,
               case when v_sort_explicit and v_sort = 'priceAsc' then s.min_price end asc nulls last,
               case when v_sort_explicit and v_sort = 'priceDesc' then s.max_price end desc nulls last,
               case when v_sort_explicit and v_sort = 'discount' then s.max_discount end desc nulls last,
               case when v_sort_explicit and v_sort = 'stockAsc' then s.min_stock end asc nulls last,
               case when v_sort_explicit and v_sort = 'stockDesc' then s.max_stock end desc nulls last,
               case when v_sort_explicit and v_sort = 'updated' then s.updated_at end desc nulls last,
               case when v_search is not null and v_sort_explicit then s.score end desc,
               s.product_name,
               s.product_id
           ) as rn
    from scored s
  )
  select pr.id, pr.name, pr.arabic_name, pr.description, pr.dosage, pr.strength, pr.package_size,
         pr.barcode, pr.uses, pr.certification, pr.category, pr.image_url,
         r.score, r.total_count
  from ranked r
  join public.products pr on pr.id = r.product_id
  where r.rn > v_offset and r.rn <= v_offset + v_limit
  order by r.rn;
end;
$$;

-- Admin provider-offer search. One row per (provider, product) offer, so multiple offers for one product stay separate.
drop function if exists public.search_admin_provider_offers(text, uuid, text, text, text, text, text, boolean, integer, integer);
create function public.search_admin_provider_offers(
  p_search text default null,
  p_provider_id uuid default null,
  p_provider_type text default null,
  p_category text default null,
  p_stock text default null,
  p_availability text default null,
  p_sort text default 'updated',
  p_sort_explicit boolean default false,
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
  dosage text,
  strength text,
  package_size text,
  barcode text,
  description text,
  uses text,
  category text,
  image_url text,
  consumer_price numeric,
  discount_percentage numeric,
  pharmacist_price numeric,
  stock_quantity integer,
  is_available boolean,
  relevance double precision,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions, public
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_search text;
  v_tsq tsquery;
  v_trgm boolean;
  v_short boolean;
  v_sp uuid[];
  v_sv uuid[];
  v_n bigint;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_category text := nullif(nullif(p_category, 'all'), '');
  v_type text := nullif(nullif(p_provider_type, 'all'), '');
  v_stock text := nullif(nullif(p_stock, 'all'), '');
  v_avail text := nullif(nullif(p_availability, 'all'), '');
  v_sort text := coalesce(p_sort, 'updated');
  v_sort_explicit boolean := coalesce(p_sort_explicit, false);
begin
  perform public.medsupply_require_admin();
  if p_offset is not null and p_offset > 100000 then
    raise exception 'Offset is too large; maximum offset is 100000' using errcode = '22023';
  end if;
  if p_search is not null and char_length(p_search) > 100 then
    raise exception 'Search text is too long' using errcode = '22023';
  end if;

  v_search := nullif(public.medsupply_search_normalize(coalesce(p_search, '')), '');
  if v_search is null and nullif(btrim(coalesce(p_search, '')), '') is not null then
    return;
  end if;
  v_tsq := public.medsupply_search_prefix_tsquery(v_search);
  v_trgm := v_search is not null and char_length(v_search) >= 3;
  v_short := v_search is not null and char_length(v_search) < 3;
  if v_short then
    v_sp := public.medsupply_search_short_product_ids(v_search, 2000);
    v_sv := public.medsupply_search_short_provider_ids(v_search, 200);
    select count(*) into v_n from (
      select 1 from public.product_offers o
      where o.product_id = any(v_sp) or o.provider_id = any(v_sv)
      limit 20001
    ) t;
    if v_n > 20000 then
      raise exception 'SEARCH_QUERY_TOO_BROAD' using errcode = '54000';
    end if;
  end if;

  return query
  with mp as (
    select pr.id
    from public.products pr
    where v_search is not null and not v_short
      and (pr.search_vector @@ v_tsq
           or (v_trgm and (pr.search_text like '%' || v_search || '%' or v_search <% pr.search_text)))
  ),
  mv as (
    select pv.id
    from public.providers pv
    where v_search is not null and not v_short and pv.deleted_at is null
      and (pv.search_vector @@ v_tsq
           or (v_trgm and (pv.search_text like '%' || v_search || '%' or v_search <% pv.search_text)))
  ),
  matched as (
    select o.provider_id, o.product_id from public.product_offers o where v_search is null
    union
    select o.provider_id, o.product_id from public.product_offers o where o.product_id in (select mp.id from mp)
    union
    select o.provider_id, o.product_id from public.product_offers o where o.provider_id in (select mv.id from mv)
    union
    select o.provider_id, o.product_id from public.product_offers o
    where v_short and (o.product_id = any(v_sp) or o.provider_id = any(v_sv))
  ),
  base as (
    select o.provider_id, o.product_id, o.consumer_price, o.discount_percentage, o.pharmacist_price,
           o.stock_quantity, o.is_available, o.updated_at,
           pv.name as provider_name, pv.provider_type,
           pr.name as product_name,
           case when v_search is null then 0.0::double precision
                else public.medsupply_product_search_score(
                       pr.search_name, pr.search_arabic_name, pr.search_other, pr.search_text,
                       v_search, pr.search_vector @@ v_tsq)
           end as product_score,
           case when v_search is null then 0.0::double precision
                else public.medsupply_provider_search_score(
                       pv.search_name, pv.search_text, v_search, pv.search_vector @@ v_tsq)
           end as provider_score
    from matched m
    join public.product_offers o on o.provider_id = m.provider_id and o.product_id = m.product_id
    join public.products pr on pr.id = o.product_id
    join public.providers pv on pv.id = o.provider_id
    where pv.deleted_at is null
      and (p_provider_id is null or o.provider_id = p_provider_id)
      and (v_type is null or pv.provider_type::text = v_type)
      and (v_category is null or pr.category = v_category)
      and (v_avail is null
           or (v_avail = 'active' and o.is_available)
           or (v_avail = 'inactive' and not o.is_available))
      and (v_stock is null
           or (v_stock = 'available' and (o.stock_quantity is null or o.stock_quantity > 5))
           or (v_stock = 'low_stock' and o.stock_quantity between 1 and 5)
           or (v_stock = 'out_of_stock' and o.stock_quantity = 0))
  ),
  scored as (
    select b.*,
           greatest(b.product_score, b.provider_score)
             + case when b.product_score >= 40 and b.provider_score >= 24 then 5.0::double precision else 0.0::double precision end as score
    from base b
  ),
  ranked as (
    select s.*,
           count(*) over () as total_count,
           row_number() over (
             order by
               case when v_search is null and not v_sort_explicit then s.updated_at end desc nulls last,
               case when v_search is not null and not v_sort_explicit then s.score end desc,
               case when v_sort_explicit and v_sort = 'name' then s.product_name end asc,
               case when v_sort_explicit and v_sort = 'priceAsc' then s.pharmacist_price end asc nulls last,
               case when v_sort_explicit and v_sort = 'priceDesc' then s.pharmacist_price end desc nulls last,
               case when v_sort_explicit and v_sort = 'discount' then s.discount_percentage end desc nulls last,
               case when v_sort_explicit and v_sort = 'stockAsc' then s.stock_quantity end asc nulls last,
               case when v_sort_explicit and v_sort = 'stockDesc' then s.stock_quantity end desc nulls last,
               case when v_sort_explicit and v_sort = 'updated' then s.updated_at end desc nulls last,
               case when v_search is not null and v_sort_explicit then s.score end desc,
               s.updated_at desc nulls last,
               s.product_name,
               s.provider_name,
               s.provider_id,
               s.product_id
           ) as rn
    from scored s
  )
  select r.provider_id,
         r.provider_name,
         r.provider_type,
         r.product_id,
         pr.name,
         pr.arabic_name,
         pr.dosage,
         pr.strength,
         pr.package_size,
         pr.barcode,
         pr.description,
         pr.uses,
         pr.category,
         pr.image_url,
         r.consumer_price,
         r.discount_percentage,
         r.pharmacist_price,
         r.stock_quantity,
         r.is_available,
         r.score,
         r.total_count
  from ranked r
  join public.products pr on pr.id = r.product_id
  where r.rn > v_offset and r.rn <= v_offset + v_limit
  order by r.rn;
end;
$$;

revoke all on function public.search_catalog_products(text, integer, integer) from public, anon, authenticated;
revoke all on function public.search_eligible_offers(text, integer, integer) from public, anon, authenticated;
revoke all on function public.search_admin_catalog_products(text,text,text,text,text,text,boolean,integer,integer) from public, anon, authenticated;
revoke all on function public.search_admin_provider_offers(text,uuid,text,text,text,text,text,boolean,integer,integer) from public, anon, authenticated;

grant execute on function public.search_catalog_products(text, integer, integer) to authenticated;
grant execute on function public.search_eligible_offers(text, integer, integer) to authenticated;
grant execute on function public.search_admin_catalog_products(text,text,text,text,text,text,boolean,integer,integer) to authenticated;
grant execute on function public.search_admin_provider_offers(text,uuid,text,text,text,text,text,boolean,integer,integer) to authenticated;

revoke all on function public.medsupply_search_short_product_ids(text, integer) from public, anon, authenticated;
revoke all on function public.medsupply_search_short_provider_ids(text, integer) from public, anon, authenticated;

commit;
