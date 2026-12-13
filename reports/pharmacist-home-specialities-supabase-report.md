# Pharmacist Home Specialities Supabase Report

## Objective and scope

Connected the existing Pharmacist Home Specialities section to the deployed `products.category` text field and added paginated eligible category offer listings. No Home sections, Search, Best Prices, Stores, Manufacturers, Cosmetics, or Admin functionality were changed.

## Files changed

- `MedSupply/supabase/migrations/202612130002_pharmacist_category_offers_rpcs.sql`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/specialty_layout/index.tsx`
- `MedSupply/src/app/layouts/specialty_layout/styles.ts`
- `MedSupply/src/app/layouts/specialty_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/specialty_detail_layout/styles.ts`

## Existing UI and components reused

- Existing Home-to-Specialities navigation and `SpecialtyLayout` two-column grid.
- Existing `SpecialtyDetailLayout` offer list and `AppHeader`.
- Existing `ProductCard`, cart/favorites state, theme colors, category localization utility, and RTL text conventions.
- Existing retry, loading, empty, refresh, and load-more patterns.

## Deployed schema verification

- `database_schema.json` confirms `public.products.category` is nullable `text`.
- Categories are loaded directly from distinct non-null, trimmed non-empty product categories.
- Category values are canonicalized only for grouping and matching; display text uses the lowest original category spelling in each canonical group.

## New RPCs

### `public.list_product_categories()`

Returns:

- `category text`

Behavior:

- Revalidates approved Pharmacist or Admin authorization.
- Groups non-null, non-empty categories by `medsupply_canon(category)`.
- Excludes categories that have no available, positive-stock offer from an active, non-deleted provider with valid Pharmacist delivery coverage.
- Counts eligible `product_offers` rows in each canonical product category and returns one display category per canonical group.
- Orders categories by descending eligible-offer count, then canonical category name and display name for stable ties.
- Does not fetch full product rows.

### `public.list_category_eligible_offers(p_category text, p_limit integer default 25, p_offset integer default 0)`

Returns:

- Provider ID/name/type
- Product ID/name/Arabic name
- Strength, dosage, package size, barcode
- Description, uses, certification, category
- Active ingredient IDs/names
- Consumer price, discount percentage, pharmacist price, stock quantity, availability

Behavior:

- Revalidates approved Pharmacist or Admin authorization.
- Rejects null/empty/over-100-character category values.
- Limits page size to 1–100 and returns 25 by default.
- Rejects offsets above 100000 with `22023`; negative offsets normalize to zero.
- Filters products by canonical category equality.
- Returns only available offers with positive stock.
- Requires active, non-deleted providers.
- Applies exact area, city-wide, or governorate-wide delivery coverage for Pharmacists.
- Admin callers are not restricted by Pharmacist delivery coverage.
- Orders results by product name, strength, provider name, provider ID, offer provider ID, and product ID.

## Security

Both RPCs use:

- `SECURITY DEFINER`
- Fixed `search_path = ''`
- Existing `is_admin()` and `is_approved_pharmacist()` authorization helpers
- `REVOKE ALL ... FROM PUBLIC, anon`
- `GRANT EXECUTE ... TO authenticated`

No tables, columns, indexes, enums, RLS policies, or existing RPCs are created or changed.

## Application behavior

### Categories

- `SpecialtyLayout` now calls `getProductCategoriesAsync()` instead of the legacy `specialties` table.
- Distinct categories from `products.category` are displayed in the existing two-column grid.
- Null, blank, and whitespace-only categories are excluded by the RPC.
- Existing category localization is reused for known category names/descriptions.

### Category offers

- `SpecialtyDetailLayout` calls `getCategoryOffersAsync(category, offset, 25)`.
- Each provider/product pair remains independent.
- Provider name/type is displayed beneath each existing `ProductCard`.
- Pagination uses a 25-row page and a one-row lookahead for `hasMore`.
- Loading-more, refresh, retry, empty, and error states are preserved.
- Stale responses and duplicate concurrent loads are guarded by request/in-flight refs.
- Selecting another category passes that exact category name to `getCategoryOffersAsync`; the RPC canonicalizes it and matches `medsupply_canon(products.category)`, so the selected speciality/category receives only offers whose products belong to that category.
- Back navigation returns to the existing category grid; the expected selected-category detail state is cleared by the existing root back flow.

- Pull-to-refresh reloads the eligible categories in the existing two-column Specialities grid, matching the Best Prices refresh pattern.

## Supabase relationships

- `product_offers.provider_id -> providers.id`
- `product_offers.product_id -> products.id`
- `providers` active/non-deleted status
- `provider_delivery_areas` area/city/governorate coverage
- `medsupply_geo_area_path` for Pharmacist area resolution

## Localization

No `i18n.ts` changes and no new translation keys.

Reused existing keys include:

- `specialties`
- `loadingSpecialties`
- `unableLoadSpecialties`
- `noSpecialtiesAvailable`
- `loading`
- `unableLoadSpecialty`
- `retry`
- `noMatchingProductsFound`
- `stores`
- `manufacturers`

## Validation

- `./node_modules/.bin/tsc --noEmit` now passes with no TypeScript errors.
- Category layout, category detail layout, database abstraction, IOC container, and Supabase model have no VS Code diagnostics.
- Full TypeScript validation reports six existing errors in `supabase_database.ts` order hydration: missing `hydrateOrders` method calls at the order loading lines. These are unrelated to the category implementation and were not changed.
- No tests or test files were created.
- No migration was deployed.

## Runtime correction

- Corrected `list_category_eligible_offers` to select `pr.active_ingredient_ids`, which matches the RPC's declared `active_ingredient_ids` return column.
- Added a retry action and development diagnostics to `SpecialtyLayout`.
- The category RPC migration is still not deployed/verified. Until it is deployed, the layout must remain in its error state because there is no authorized direct Pharmacist fallback for central catalog categories.

## Category Frequency Ranking

- Category groups are ordered by descending eligible `product_offers` row count, then canonical category name and display name for deterministic ties.

- Why a category can be visible with no offers: the category grid now appears only for categories with at least one eligible provider offer. Central categories containing products but lacking an available, positive-stock, covered, active-provider offer are excluded.
