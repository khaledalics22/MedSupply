-- Step 3.7.5: Recipient-scoped Pharmacist offer invalidation.
-- Does not add Pharmacist SELECT access to product_offers.
-- Offer data must be re-fetched through search_eligible_offers().

begin;

do $$
begin
  if to_regprocedure(
    'public.medsupply_create_notification(public.user_role,text,text,uuid,jsonb,text,uuid[],uuid,uuid,uuid,uuid)'
  ) is null then
    raise exception 'Offer invalidation migration failed: shared notification RPC is missing';
  end if;

  if to_regprocedure(
    'public.medsupply_provider_covers_area(uuid,text)'
  ) is null then
    raise exception 'Offer invalidation migration failed: provider coverage helper is missing';
  end if;

  if to_regclass('public.product_offers') is null
     or to_regclass('public.provider_delivery_areas') is null
     or to_regclass('public.providers') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.admin_notification_recipients') is null then
    raise exception 'Offer invalidation migration failed: required tables are missing';
  end if;
end;
$$;

create index if not exists profiles_approved_pharmacist_area_idx
  on public.profiles (id, area_id)
  where role = 'pharmacist'
    and account_status = 'approved';

create or replace function public.medsupply_offer_realtime_invalidation_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
volatile
as $$
declare
  v_provider_id uuid;
  v_product_id uuid;
  v_change_type text;
  v_recipients uuid[];
  v_payload jsonb;
begin
  if tg_op = 'DELETE' then
    v_provider_id := old.provider_id;
    v_product_id := old.product_id;
    v_change_type := 'deleted';

  elsif tg_op = 'INSERT' then
    v_provider_id := new.provider_id;
    v_product_id := new.product_id;
    v_change_type := 'inserted';

  else
    v_provider_id := new.provider_id;
    v_product_id := new.product_id;

    if new.provider_id is distinct from old.provider_id
       or new.product_id is distinct from old.product_id
       or new.stock_quantity is distinct from old.stock_quantity
       or new.is_available is distinct from old.is_available
       or new.consumer_price is distinct from old.consumer_price
       or new.discount_percentage is distinct from old.discount_percentage then

      if new.stock_quantity = 0 or new.is_available = false then
        v_change_type := 'ineligible';

      elsif new.stock_quantity is distinct from old.stock_quantity
         or new.is_available is distinct from old.is_available then
        v_change_type := 'stock_or_availability_changed';

      elsif new.provider_id is distinct from old.provider_id
         or new.product_id is distinct from old.product_id then
        v_change_type := 'offer_relationship_changed';

      else
        v_change_type := 'price_or_discount_changed';
      end if;

    else
      return null;
    end if;
  end if;

  select coalesce(array_agg(p.id order by p.id), '{}'::uuid[])
    into v_recipients
  from public.profiles p
  where p.role = 'pharmacist'
    and p.account_status = 'approved'
    and p.area_id is not null
    and public.medsupply_provider_covers_area(
      v_provider_id,
      p.area_id
    )
    and exists (
      select 1
      from public.providers pv
      where pv.id = v_provider_id
        and pv.status = 'active'
        and pv.deleted_at is null
    );

  if coalesce(array_length(v_recipients, 1), 0) = 0 then
    return null;
  end if;

  v_payload := jsonb_build_object(
    'provider_id', v_provider_id,
    'product_id', v_product_id,
    'change_type', v_change_type
  );

  perform public.medsupply_create_notification(
    'pharmacist',
    'offer_invalidation',
    'offer',
    v_provider_id,
    v_payload,
    'offer_invalidation:'
      || v_provider_id::text || ':'
      || v_product_id::text || ':'
      || v_change_type || ':transition:'
      || gen_random_uuid()::text,
    v_recipients,
    null,
    null,
    v_provider_id,
    v_product_id
  );

  return null;
end;
$$;

drop trigger if exists product_offers_realtime_invalidation_trigger
  on public.product_offers;

create trigger product_offers_realtime_invalidation_trigger
  after insert or update or delete
  on public.product_offers
  for each row
  execute function public.medsupply_offer_realtime_invalidation_trigger();

commit;