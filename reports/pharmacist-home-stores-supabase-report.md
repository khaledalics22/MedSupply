# Pharmacist Home Stores Supabase Report

## Objective and scope

Connected the existing Pharmacist Home Stores section to Supabase for store listing and preserved the existing Pharmacist Store Detail navigation.

## Files changed

- `MedSupply/supabase/migrations/202612130003_pharmacist_stores_rpc.sql`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/stores_layout/index.tsx`
- `MedSupply/src/app/layouts/stores_layout/styles.ts`

## Existing UI and layouts reused

- Existing Stores grid and `AppHeader`.
- Existing `SearchBar` and `StoreDetailLayout` for Pharmacist navigation.
- Existing root `selectedItem` store navigation path passes the selected store/provider ID into `StoreDetailLayout`.
- Existing Provider Details Admin layout was not modified or used for Pharmacist Stores.

## RPC

`public.list_eligible_stores(p_search text default null, p_limit integer default 25, p_offset integer default 0)`:

- Requires approved Pharmacist or Admin authorization.
- Filters `providers.provider_type = 'store'`, active status, and non-null deleted timestamp filtering (`deleted_at is null`).
- Pharmacists are restricted to providers covering their registered area, city, or governorate.
- Admin callers remain unrestricted by Pharmacist delivery coverage.
- Searches the provider name with canonical database-side text matching.
- Limits search text to 100 characters.
- Limits offsets to 100000 and page size to 1–100.
- Orders by provider name and provider ID and returns 25 rows per application page request.
- Uses `SECURITY DEFINER`, fixed `search_path = ''`, revokes `PUBLIC`/`anon`, and grants `authenticated`.

No table, column, index, RLS policy, or existing RPC changes are included.

## Application behavior

- Stores load through `getEligibleStorePageAsync()` with 25-row pages and one-row lookahead.
- Search uses the existing store search translation key and 300 ms debounce.
- Search changes reset pagination to offset zero.
- Loading, loading-more, refresh, retry, empty, and error states are implemented.
- Request IDs prevent stale responses; an in-flight guard prevents duplicate requests.
- Each store remains in the existing two-column grid and opens the existing Pharmacist `StoreDetailLayout` by provider/store ID.
- Android/back behavior remains the existing root `selectedItem` flow.

## Validation

- `./node_modules/.bin/tsc --noEmit` passed.
- Modified Stores layout, styles, types, database abstraction, IOC container, and Supabase provider files have no VS Code diagnostics.
- No Expo process or tests were run.
- Migration was not deployed.
- Live RPC execution and live store/coverage data were not verified.

## Deployment status

The migration source is present at `MedSupply/supabase/migrations/202612130003_pharmacist_stores_rpc.sql`. Its live deployment status is unverified.
