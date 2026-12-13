# Pharmacist Unified Search Center Report

## Objective and scope

Implemented the Pharmacist Unified Search Center for the existing bottom-navigation Search destination, with Offers, Products, and Alternatives modes. The implementation includes RPC-backed database search, paginated loading, result state preservation, and direct navigation to the existing Product Details layout.

## Files changed

- `MedSupply/supabase/migrations/202612130001_pharmacist_search_rpcs.sql`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/search_layout/index.tsx`
- `MedSupply/src/app/layouts/search_layout/unified_search.tsx`
- `MedSupply/src/app/index.tsx`

## Existing layouts and components reused

- Existing bottom-navigation Search destination.
- Existing `SearchBar`, `ProductCard`, theme styles, and App state cart/favorites behavior.
- Existing `ProductDetailLayout` through `onProductSelected` navigation.
- Existing English/Arabic localization mechanism; `i18n.ts` was not modified.

## Search modes

### Offers

- Searches eligible provider-specific offers using `search_eligible_offers`.
- Each provider/product pair is returned independently.
- 300 ms input debounce, 25-result pages, loading-more, refresh, retry, empty, and error states.
- Show Alternatives opens the associated source product.

### Products

- Searches the central catalog using `search_catalog_products`.
- Central catalog products remain visible even when no eligible offer is available.
- Available offers are associated with the product result.
- Show Alternatives opens the associated source product.

### Alternatives

- Direct mode searches the catalog until a source product is selected.
- Show Alternatives from an Offer or Product automatically loads Level 1 alternatives for that product.
- The source product is displayed and excluded from alternatives.
- Search state and source product are preserved in the top-level Pharmacist app state.

## Searchable fields

- `search_catalog_products`: English name, Arabic name, barcode, dosage, strength, package size, and active ingredient names.
- `search_eligible_offers`: English/Arabic name, barcode, dosage, strength, package size, provider name, and active ingredient names.
- `search_product_alternatives`: source product selected by ID; no arbitrary text catalog download is performed.

## Supabase RPC signatures

### `public.search_catalog_products(p_search text default null, p_limit integer default 25, p_offset integer default 0)`

Minimum returned fields:

- `id`, `name`, `arabic_name`, `description`, `dosage`, `strength`, `package_size`, `barcode`
- `uses`, `certification`, `category`, `active_ingredient_ids`, `active_ingredient_names`
- `available_offer_count`, `available_offers`

### `public.search_eligible_offers(p_search text default null, p_limit integer default 25, p_offset integer default 0)`

Minimum returned fields:

- Provider and product IDs/names/types
- Arabic name, strength, dosage, package size, barcode, description, uses, certification, category
- Active ingredient IDs/names
- Consumer price, discount percentage, pharmacist price, stock quantity, availability

### `public.search_product_alternatives(p_source_product_id uuid, p_limit integer default 25, p_offset integer default 0)`

Minimum returned fields:

- `match_level`
- Product identity and catalog fields
- Active ingredient IDs/names
- `available_offer_count`, `available_offers`

The RPCs enforce approved Pharmacist or Admin authorization, fixed `search_path = ''`, search length limits, offset limits, and page limits of 1–100. Execution is revoked from `PUBLIC` and `anon` and granted to `authenticated`.

## Authorization and eligibility

- All RPCs call `public.is_admin()` or `public.is_approved_pharmacist()` and reject unauthorized callers.
- Pharmacist offer/catalog-offer results remain restricted to active, non-deleted providers covering the caller's registered area.
- Offers require `is_available = true` and `stock_quantity > 0`.
- Pharmacist delivery eligibility uses the existing area/city/governorate coverage relationships.
- Admin callers are not restricted by Pharmacist delivery coverage.

## Level 1 alternatives

- Uses the complete `active_ingredient_ids` sets with set containment in both directions.
- Requires canonical strength equality.
- Applies dosage compatibility when both dosage values are present; missing dosage does not fabricate incompatibility.
- Excludes the source product itself.
- Products are labeled through the existing “similar products” translation rather than as clinically interchangeable products.

## Therapeutic Level 2

Not implemented. The deployed product model contains `uses`, `category`, and `certification`, but no reliable explicit therapeutic equivalence/classification relationship sufficient to establish interchangeability. Category or use text is not used to infer broader alternatives.

## Pagination and stale-request protection

- Database-side pagination uses stable name/strength/provider/ID ordering for offers and name/ID ordering for catalog results.
- The UI uses 25-result pages and fetches one extra row to determine `hasMore`.
- A 300 ms debounce is applied to text input.
- Request IDs prevent stale responses replacing newer requests.
- In-flight guards prevent duplicate concurrent loading and loading-more requests.
- Pull-to-refresh uses the current mode, query, and source product.

## Navigation and state preservation

- Search mode, query, and source product are maintained by `AppContent` state while navigating to details and back.
- Android back behavior remains handled by the existing root app state.
- Existing Product Details is reused.
- No bottom-navigation items or Home sections were changed.

## Database changes

No tables, columns, indexes, enums, RLS policies, or existing RPC definitions were changed. The only database change is the new migration containing three RPC objects.

## Translation keys

No new translation keys were added and `i18n.ts` was not modified. The implementation reuses existing keys such as:

- `offersManagement`
- `products`
- `similarProducts`
- `searchProducts`
- `searchProductDosage`
- `clear`
- `loading`
- `retry`
- `unableLoadSearchProducts`
- `noMatchingProductsFound`
- `noOffersFound`
- `similarExistingProducts`
- `productDetails`
- `stores`
- `manufacturers`

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed with no TypeScript errors.
- VS Code diagnostics for modified application files: no errors.
- No Expo process was started.
- No application, Supabase runtime, or RPC execution was tested live.
- The migration has not been applied to a Supabase environment in this implementation.

## Runtime follow-up

- The source migration is not recorded in `database_schema.json`, indicating it was not deployed at the time of inspection.
- Offers now use the new `search_eligible_offers` RPC when deployed and automatically fall back to the existing `list_eligible_offers` RPC only when the new function is missing.
- The fallback preserves existing eligibility and delivery-coverage filtering but does not provide barcode or broad offer search fields beyond the existing RPC's returned fields.
- Products and alternatives do not have a fallback that bypasses Pharmacist RLS or fabricates catalog records; they will show the existing load error until `search_catalog_products` and `search_product_alternatives` are deployed.
- Development diagnostics identify the failing search mode, query, source product ID, and Supabase error message.

## Remaining limitations

- The RPC migration requires deployment and live authorization verification.
- Therapeutic Level 2 alternatives cannot be reliably implemented from the current schema without a verified classification or relationship.
- Product cards for catalog/no-offer results intentionally show no fabricated price or purchasable availability.
- Runtime delivery coverage, RLS, and RPC behavior remain dependent on the deployed session/profile and geography data.

## Final verification

### SQL migration comparison

Verified migration: `MedSupply/supabase/migrations/202612130001_pharmacist_search_rpcs.sql`.

- Search text is limited to 100 characters.
- Page limits are correctly bounded to `1..100` by `least(greatest(coalesce(p_limit, 25), 1), 100)`.
- All three RPCs enforce the 100000 maximum offset.
- Level 1 alternatives require non-empty canonical source and candidate strengths.
- Offers fallback uses exact missing-function error detection and no generic `does not exist` text matching.
- All three functions use `SECURITY DEFINER`, `set search_path = ''`, revoke `PUBLIC`/`anon`, and grant `authenticated`.
- The migration does not create, alter, or delete tables, columns, indexes, enums, RLS policies, or existing RPCs.

### Active-ingredient and alternative matching

- Level 1 alternatives use bidirectional UUID-array containment:
  - `candidate.active_ingredient_ids @> source.active_ingredient_ids`
  - `source.active_ingredient_ids @> candidate.active_ingredient_ids`
- This verifies complete set equality, with no partial one-ingredient matching.
- The source and candidate arrays must be non-empty.
- Candidate and source strengths are compared with canonical whitespace/case normalization.
- Dosage compatibility is implemented consistently: if either canonical dosage is empty/missing, it is treated as compatible; if both are present, canonical dosage values must be equal.
- The source product is excluded by `pr.id <> v_source.id`.
- No therapeutic Level 2 relationship is inferred or implemented.
- **Correction applied:** the source must have a non-null strength whose canonical form is non-empty. Candidates must also be non-null and have a non-empty canonical strength before canonical strength equality is evaluated.

### Geographic and authorization behavior

- `is_admin()` and `is_approved_pharmacist()` are deterministic for one authenticated caller: they derive `auth.uid()` and require an exact profile role/status.
- Both helpers are `SECURITY DEFINER` with fixed `search_path = ''`.
- The migration rechecks approved Pharmacist/Admin authorization inside each RPC.
- `medsupply_geo_area_path(p_area_id)` joins area, city, and governorate and marks the path usable only when the hierarchy exists and configured active flags are true.
- Missing or invalid Pharmacist `area_id` yields no usable city/governorate path and therefore no covered offer for Pharmacists.
- `medsupply_provider_covers_area()` checks exact area coverage, city-wide coverage, or governorate-wide coverage deterministically.
- Pharmacist offers and catalog-associated offers repeat active-provider, non-deleted-provider, delivery-coverage, availability, and positive-stock predicates.
- No unrestricted catalog or coverage bypass is present.

### Offers fallback behavior

- The application first calls `search_eligible_offers`.
- It falls back to `list_eligible_offers` only for exact `PGRST202` or PostgreSQL `42883` errors that identify `search_eligible_offers` and include function/signature context where needed.
- Authorization, input, missing-relation, and ordinary database errors do not trigger the fallback.

### Migration-unavailable application behavior

- **Offers:** new-RPC missing causes the existing `list_eligible_offers` fallback. Eligibility remains enforced by that legacy RPC. If the legacy RPC also fails or returns no rows, the UI renders retry/error or no-matching state according to the result.
- **Products:** `search_catalog_products` is unavailable, so the RPC call fails and the UI shows “Unable to load search products” with Retry. It does not download or fabricate catalog products.
- **Alternatives — direct mode:** an empty query remains a source-selection prompt. A non-empty catalog search calls `search_catalog_products` and shows the load error if unavailable. With a selected source product, `search_product_alternatives` fails and shows the load error.
- **Alternatives — from Offer/Product:** the source product is set locally, but `search_product_alternatives` is unavailable and the UI shows the load error.
- The UI distinguishes loading, error/retry, empty, loading-more, refresh, and pull-to-refresh states; no success behavior is claimed where RPCs are unavailable.

### State restoration after Product Details

- `searchMode`, `searchQuery`, and `searchSourceProduct` are top-level `AppContent` state, separate from the unmounted Search layout.
- `onModeChange`, `onQueryChange`, and `onSourceProductChange` update those top-level values immediately.
- Opening Product Details sets `selectedProductId`; back from the details layout clears only `selectedProductId`.
- Returning to the existing `tab === 'search'` route passes the previously stored mode, query, and source product back into `UnifiedSearch`; therefore mode, query, and source product should restore correctly.
- Local Search layout state is recreated, but top-level state is the source of truth. This behavior was verified statically; live navigation was not run.

## Exact migration deployment status

- The migration file exists in source.
- `database_schema.json` contains no `search_catalog_products`, `search_eligible_offers`, or `search_product_alternatives` RPC definitions.
- No Supabase CLI or verified remote deployment connection is available in the workspace, so live remote deployment cannot be established from this environment.
- The exact status is: **source migration present; live deployment unverified and not established**. It must not be treated as applied to the deployed database.

## Final verification limitations

- No migration was deployed.
- No Expo process or live Supabase session was used.
- Live RPC behavior and remote privilege metadata were not queried.

## Three confirmed corrections applied to source

1. Maximum offset: all three RPCs now reject `p_offset > 100000` with `22023`; negative offsets remain normalized to zero. The limit is documented in the migration.
2. Alternative strength: both source and candidate strengths must be non-null and have a non-empty canonical value before complete-set alternative matching proceeds.
3. Offers fallback: application fallback requires exact `PGRST202` or `42883` plus context identifying `search_eligible_offers`; generic `does not exist` text is ignored.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed with no TypeScript errors.
- VS Code diagnostics for modified application files: no errors.
- No Expo process was started.
- No application, Supabase runtime, or RPC execution was tested live.
- The migration has not been applied to a Supabase environment in this implementation.

## Runtime follow-up

- The source migration is not recorded in `database_schema.json`, indicating it was not deployed at the time of inspection.
- Offers now use the new `search_eligible_offers` RPC when deployed and automatically fall back to the existing `list_eligible_offers` RPC only when the new function is missing.
- The fallback preserves existing eligibility and delivery-coverage filtering but does not provide barcode or broad offer search fields beyond the existing RPC's returned fields.
- Products and alternatives do not have a fallback that bypasses Pharmacist RLS or fabricates catalog records; they will show the existing load error until `search_catalog_products` and `search_product_alternatives` are deployed.
- Development diagnostics identify the failing search mode, query, source product ID, and Supabase error message.

## Remaining limitations

- The RPC migration requires deployment and live authorization verification.
- Therapeutic Level 2 alternatives cannot be reliably implemented from the current schema without a verified classification or relationship.
- Product cards for catalog/no-offer results intentionally show no fabricated price or purchasable availability.
- Runtime delivery coverage, RLS, and RPC behavior remain dependent on the deployed session/profile and geography data.

## Final verification

### SQL migration comparison

Verified migration: `MedSupply/supabase/migrations/202612130001_pharmacist_search_rpcs.sql`.

- Search text is limited to 100 characters.
- Page limits are correctly bounded to `1..100` by `least(greatest(coalesce(p_limit, 25), 1), 100)`.
- All three RPCs enforce the 100000 maximum offset.
- Level 1 alternatives require non-empty canonical source and candidate strengths.
- Offers fallback uses exact missing-function error detection and no generic `does not exist` text matching.
- All three functions use `SECURITY DEFINER`, `set search_path = ''`, revoke `PUBLIC`/`anon`, and grant `authenticated`.
- The migration does not create, alter, or delete tables, columns, indexes, enums, RLS policies, or existing RPCs.

### Active-ingredient and alternative matching

- Level 1 alternatives use bidirectional UUID-array containment:
  - `candidate.active_ingredient_ids @> source.active_ingredient_ids`
  - `source.active_ingredient_ids @> candidate.active_ingredient_ids`
- This verifies complete set equality, with no partial one-ingredient matching.
- The source and candidate arrays must be non-empty.
- Candidate and source strengths are compared with canonical whitespace/case normalization.
- Dosage compatibility is implemented consistently: if either canonical dosage is empty/missing, it is treated as compatible; if both are present, canonical dosage values must be equal.
- The source product is excluded by `pr.id <> v_source.id`.
- No therapeutic Level 2 relationship is inferred or implemented.
- **Correction applied:** the source must have a non-null strength whose canonical form is non-empty. Candidates must also be non-null and have a non-empty canonical strength before canonical strength equality is evaluated.

### Geographic and authorization behavior

- `is_admin()` and `is_approved_pharmacist()` are deterministic for one authenticated caller: they derive `auth.uid()` and require an exact profile role/status.
- Both helpers are `SECURITY DEFINER` with fixed `search_path = ''`.
- The migration rechecks approved Pharmacist/Admin authorization inside each RPC.
- `medsupply_geo_area_path(p_area_id)` joins area, city, and governorate and marks the path usable only when the hierarchy exists and configured active flags are true.
- Missing or invalid Pharmacist `area_id` yields no usable city/governorate path and therefore no covered offer for Pharmacists.
- `medsupply_provider_covers_area()` checks exact area coverage, city-wide coverage, or governorate-wide coverage deterministically.
- Pharmacist offers and catalog-associated offers repeat active-provider, non-deleted-provider, delivery-coverage, availability, and positive-stock predicates.
- No unrestricted catalog or coverage bypass is present.

### Offers fallback behavior

- The application first calls `search_eligible_offers`.
- It falls back to `list_eligible_offers` only for exact `PGRST202` or PostgreSQL `42883` errors that identify `search_eligible_offers` and include function/signature context where needed.
- Authorization, input, missing-relation, and ordinary database errors do not trigger the fallback.

### Migration-unavailable application behavior

- **Offers:** new-RPC missing causes the existing `list_eligible_offers` fallback. Eligibility remains enforced by that legacy RPC. If the legacy RPC also fails or returns no rows, the UI renders retry/error or no-matching state according to the result.
- **Products:** `search_catalog_products` is unavailable, so the RPC call fails and the UI shows “Unable to load search products” with Retry. It does not download or fabricate catalog products.
- **Alternatives — direct mode:** an empty query remains a source-selection prompt. A non-empty catalog search calls `search_catalog_products` and shows the load error if unavailable. With a selected source product, `search_product_alternatives` fails and shows the load error.
- **Alternatives — from Offer/Product:** the source product is set locally, but `search_product_alternatives` is unavailable and the UI shows the load error.
- The UI distinguishes loading, error/retry, empty, loading-more, refresh, and pull-to-refresh states; no success behavior is claimed where RPCs are unavailable.

### State restoration after Product Details

- `searchMode`, `searchQuery`, and `searchSourceProduct` are top-level `AppContent` state, separate from the unmounted Search layout.
- `onModeChange`, `onQueryChange`, and `onSourceProductChange` update those top-level values immediately.
- Opening Product Details sets `selectedProductId`; back from the details layout clears only `selectedProductId`.
- Returning to the existing `tab === 'search'` route passes the previously stored mode, query, and source product back into `UnifiedSearch`; therefore mode, query, and source product should restore correctly.
- Local Search layout state is recreated, but top-level state is the source of truth. This behavior was verified statically; live navigation was not run.

## Exact migration deployment status

- The migration file exists in source.
- `database_schema.json` contains no `search_catalog_products`, `search_eligible_offers`, or `search_product_alternatives` RPC definitions.
- No Supabase CLI or verified remote deployment connection is available in the workspace, so live remote deployment cannot be established from this environment.
- The exact status is: **source migration present; live deployment unverified and not established**. It must not be treated as applied to the deployed database.

## Final verification limitations

- No migration was deployed.
- No Expo process or live Supabase session was used.
- Live RPC behavior and remote privilege metadata were not queried.
