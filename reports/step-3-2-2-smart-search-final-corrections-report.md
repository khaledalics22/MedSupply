# Step 3.2.2 - Smart Search Final Corrections

## 1. Stock and availability semantics
Existing application rules (Admin Store/Manufacturer detail filters, `getStockStatus`):
- Unlimited stock: `stock_quantity IS NULL`. Zero: out of stock. Finite: positive value.
- Stock filter (evaluated on quantity only): available = `NULL` or `> 5`; low stock = `1..5`; out of stock = `= 0`.
- Availability filter (separate): active = `is_available`; inactive = `NOT is_available`.
- `getStockStatus` (card/status label) additionally reports an unavailable offer as `out_of_stock`; that is display logic, not the filter.

The Step 3.2.1 draft folded `is_available` into the stock filter (e.g. "out of stock" matched unavailable offers). Corrected: both RPCs now use the quantity-only stock predicate above and the separate availability predicate. The threshold 5 is the one already in the app; nothing new was introduced.
- `search_admin_provider_offers`: provider type, category, stock, availability all evaluated on the same offer row.
- `search_admin_catalog_products`: provider type, stock and availability are evaluated inside one `EXISTS` over a single offer, and the sort aggregates (min/max price, discount, stock) use the same predicate, so sort values come from qualifying offers.

Intentional differences from legacy behavior: the Admin Offers screen previously had no search or filters and defaulted to `updated_at` DESC; its default is now `name`. For stock sorts, unlimited (`NULL`) offers sort last in both directions.

## 2. Sorting
- Search active, default sort (`name`): relevance DESC, then product name, provider name, ids.
- Search active, explicit sort (price, discount, stock): the selected sort is primary, relevance secondary, then name/ids. The earlier relevance buckets were removed.
- Search inactive: sort expression (if any), then name/ids (previous default). Applied identically to products and offers. Pharmacist RPCs (no sort parameter) order by relevance, then name/ids.

## 3. Short queries (fewer than 3 normalized characters)
- No trigram, fuzzy or full-text matching. Candidates are name / Arabic-name / provider-name prefixes only, using new C-collation btree indexes `(search_name collate "C", id)`, `(search_arabic_name collate "C", id)` and `providers (search_name collate "C", id)` and an index-ordered `LIMIT`.
- Fixed candidate cap, independent of page: 200 products (by name order), 20 providers x 50 offers (by product id). Filters, scoring, sort, `count(*) over()` and pagination then run on that bounded set, so work is bounded and pages are consistent.
- Trade-offs: `total_count` for short queries is the capped set size (so `hasMore` is correct within it, not a global count); matches beyond the cap, and matches only inside later words, are not returned until the user types a third character; category/stock filters narrow the capped set rather than the full catalog. 3+ character queries still compute an exact count.

## 4. SQL static review (source reading only)
Changes made:
- Normalizer no longer relies on regex `\uXXXX` escapes: tashkeel/tatweel are deleted and Arabic punctuation is mapped to spaces with `translate(... U&'\XXXX' ...)`; ASCII punctuation uses a literal-range bracket `[!-/:-@[-`{-~]`; whitespace collapse uses `\s+`.
- Trigram indexes are created through dynamic SQL using the installed `pg_trgm` schema (`extensions` or `public`; the migration raises if it is elsewhere), so `gin_trgm_ops` resolves regardless of session `search_path`. Functions that use `<%`/`word_similarity` set `search_path = pg_catalog, extensions, public`; all other references are schema-qualified.
- Short-query helper functions are `plpgsql` with `force_custom_plan` so the prefix index can be used.
Reviewed without change: trigger names/execution (BEFORE INSERT OR UPDATE, independent of existing guard/updated_at/ingredient triggers), backfill via `UPDATE ... SET name = name` with only the `updated_at` triggers disabled, RPC authorization (`is_admin`, `is_approved_pharmacist`, `medsupply_require_admin`), `SECURITY DEFINER` with fixed search paths, revoke/grant of `authenticated` only, return types against deployed columns (`stock_quantity integer` nullable, `products.image_url`, `products.category`).
Not verifiable by reading: whether the migration parses and runs, `<%` index use, `U&` literal handling, and Arabic tokenization by `to_tsvector('simple')`.

## 5. Migration execution
Not possible. No PostgreSQL/Supabase CLI is installed; Docker exists but project rules forbid starting or modifying it, and the live database must not be touched. SQL execution remains unverified. The migration is unapplied; `database_schema.json` is unchanged.

## 6. Application integration
- Admin Products Overview: `getAdminProductOverviewAsync` (the abstraction name; there is no `searchAdminCatalogProducts`) -> `search_admin_catalog_products`.
- Admin Offers Management: `searchAdminProviderOffersAsync` -> `search_admin_provider_offers`; UI has no direct Supabase/RPC calls; `imageUrl` comes from `products.image_url`; card fields and `onOfferSelected` / `onProviderSelected` unchanged; request-id/`active` stale-response guard and page reset kept.
- Pharmacist `search_catalog_products` / `search_eligible_offers`: signatures and existing columns unchanged (extra `relevance`, `total_count` ignored/used by adapters); Pharmacist UI untouched.
- No TypeScript change was needed for the sorting/stock/short-query corrections; adapters already pass `sortMode`, filters, and use `total_count`.

## 7. TypeScript
At the start of this step `./node_modules/.bin/tsc --noEmit` reported errors (e.g. `getEligibleStorePage`, `getEligibleManufacturerPage`, `getOfferByProviderProduct`, `hydrateOrders`, `bulkUpsertProviderOffers`, `bulkReplaceProviderOffers` missing on `SupabaseProviderDatabase`, plus resulting implicit-`any` errors). The working-tree [supabase_database.ts](../src/app/models/supabase_database.ts) was missing about 280 lines that exist in the staged version; I did not remove them in this step, and my Step 3.2.1 "no diagnostics" result could not be reproduced. I restored those methods verbatim from the staged file. Result now: no diagnostics. Whether the loss occurred in Step 3.2 or 3.2.1 cannot be established from repository history (the file is not in HEAD).

## 8. Files modified
- supabase/migrations/202612170001_postgres_search_engine.sql
- src/app/models/supabase_database.ts (restored missing methods only)

## 9. Remaining unverified
All SQL behavior (syntax, planner/index use, normalization, ranking, counts, short-query caps, triggers, backfill); no query plans measured; Arabic full-text tokenization on the deployed locale; runtime behavior of the Offers screen against a live database. No tests were added or run (project rules).

New translation keys: none.
