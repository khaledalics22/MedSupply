# Pharmacist Home Manufacturers Supabase Report

## Objective and scope

Connected the existing Pharmacist Home Manufacturers section to Supabase using the unified `providers` and `provider_delivery_areas` model.

## Files changed

- `MedSupply/supabase/migrations/202612130004_pharmacist_manufacturers_rpc.sql`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/manufacturers_layout/index.tsx`
- `MedSupply/src/app/layouts/manufacturers_layout/styles.ts`

## Existing UI and layouts reused

- Existing Manufacturers grid, `AppHeader`, search bar, and RTL conventions.
- Existing Pharmacist `FactoryDetailLayout`.
- Existing `list_eligible_providers` and `list_eligible_offers` RPC patterns for exact detail lookup and Manufacturer offer mapping.
- Existing ProductCard, cart, favorites, and Product Details navigation behavior.

## New RPC

`public.list_eligible_manufacturers(p_search text default null, p_limit integer default 25, p_offset integer default 0)`:

- Requires approved Pharmacist or Admin authorization.
- Filters `provider_type = 'manufacturer'`, active status, and `deleted_at IS NULL`.
- Pharmacists are restricted to exact area, city-wide, or governorate-wide delivery coverage.
- Admin callers remain unrestricted by Pharmacist delivery coverage.
- Searches canonicalized manufacturer names database-side.
- Limits search to 100 characters, page size to 1–100, and offset to 100000.
- Orders by manufacturer name and provider ID for stable pagination.
- Uses `SECURITY DEFINER`, fixed `search_path = ''`, `REVOKE ALL` from `PUBLIC`/`anon`, and `GRANT EXECUTE` to `authenticated`.

## Application behavior

- Manufacturer listing uses 25-row pages and one-row lookahead.
- Search is debounced 300 ms and resets pagination.
- Pull-to-refresh, loading-more, retry, empty, and error states are implemented.
- Request IDs prevent stale responses and an in-flight guard prevents duplicate requests.
- Selecting a Manufacturer opens the existing `FactoryDetailLayout`, not Admin Provider Details.
- Manufacturer detail lookup reuses `list_eligible_providers` for Pharmacists and unified `providers` lookup for Admin/unrestricted sessions.
- Manufacturer products reuse eligible offer rows through `list_eligible_offers` and are filtered to the selected provider.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- Modified Manufacturer layout, styles, model types, IOC, and Supabase provider files have no VS Code diagnostics.
- No Expo process or tests were run.
- Migration was not deployed.
- Live RPC and coverage behavior were not verified.

## Database status

No schema objects or RLS policies changed. The only database change is the new Manufacturer listing RPC migration.

## Migration-unavailable runtime fallback

- Exact missing-`list_eligible_manufacturers` RPC errors (`PGRST202` or `42883`) fall back to existing `list_eligible_providers` for Pharmacists or direct Admin provider filtering.
- Pharmacist fallback data remains restricted by existing delivery coverage and is searched/paged locally for compatibility until the RPC is deployed.
- Authorization and unrelated database errors do not trigger the fallback.

## Remaining limitations

- Live RPC deployment is required for full database-side Manufacturer search and pagination.
- Manufacturer detail offers use the existing 200-row first-page limit of `list_eligible_offers`; this provides detail data but is not an independent paginated Manufacturer detail offer list.
