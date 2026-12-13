# Best Prices Empty Layout Investigation

## Reported symptom

The Pharmacist Best Prices screen displays:

`No matching products found.`

although offers exist in the database.

## Verified data flow

1. `BestPricesLayout` calls `database.getBestPriceOffersAsync(...)`.
2. `IOCContainer` routes that call to `SupabaseProviderDatabase.getBestPriceOffers()`.
3. The method calls the deployed Supabase RPC:

```text
list_eligible_offers(p_search, p_limit, p_offset)
```

4. If the RPC returns an empty array, the UI correctly renders `No matching products found.`

No client-side mapping or UI filtering converts offers to an empty array after a successful RPC call.

## Why existing offers can be absent

`list_eligible_offers` is not a general offer listing. It is intentionally fail-closed and requires every condition below:

- The caller is authenticated.
- The caller is an approved Pharmacist.
- The caller profile has a valid `area_id`.
- The caller's area resolves to a city and governorate.
- Each offer has `is_available = true`.
- Each offer has `stock_quantity > 0`.
- The provider is active.
- The provider is not deleted.
- The provider has delivery coverage matching the Pharmacist's area.

Delivery coverage matches when any one of these is true:

- Exact area coverage.
- City-wide coverage.
- Governorate-wide coverage.

The RPC also applies the search string, but the search is `null` on the initial empty Best Prices load.

## Important finding

The Pharmacist user in the supplied runtime logs has this ID:

```text
36f0a278-670c-4452-97ec-45d7a56444ad
```

The exact row conditions for this user and the existing offers were not inspected through an authenticated Supabase session, so the specific failing condition cannot yet be named as confirmed fact.

## Most likely causes

1. The Pharmacist profile has no `area_id` or has an invalid/stale geography ID.
2. The provider has no matching delivery coverage row for the Pharmacist area.
3. The offers are marked unavailable or have zero stock.
4. The providers are inactive or deleted.
5. The user account is not approved in the deployed database.

The most likely application-level mismatch is missing provider delivery coverage or a missing/invalid Pharmacist location, because the offer RPC explicitly requires both.

## Recommended confirmation query

Run as an authenticated database owner or service role for diagnosis:

```sql
select
  id,
  role,
  account_status,
  area_id
from public.profiles
where id = '36f0a278-670c-4452-97ec-45d7a56444ad';

select
  o.provider_id,
  o.product_id,
  o.is_available,
  o.stock_quantity,
  pv.name,
  pv.provider_type,
  pv.status,
  pv.deleted_at
from public.product_offers o
join public.providers pv on pv.id = o.provider_id
order by o.product_id, o.provider_id;

select
  provider_id,
  governorate_id,
  city_id,
  area_id
from public.provider_delivery_areas
order by provider_id;
```

Then call the RPC for the same authenticated Pharmacist session:

```sql
select *
from public.list_eligible_offers(null, 200, 0);
```

## Fix guidance

Do not remove delivery eligibility filtering merely to make offers appear. The application rules require Pharmacists to see only offers from providers covering their registered location.

Instead:

- Verify/fix the Pharmacist's approved status and `area_id`.
- Verify provider coverage is recorded at the area, city, or governorate level.
- Verify offer availability and positive stock.
- Verify provider status is active and `deleted_at` is null.

No schema change is currently indicated.

## Validation

- Source trace completed for the Best Prices screen and Supabase method.
- Relevant RPC migration and geography migration inspected.
- No app launch was performed.
- No tests or database changes were made.
