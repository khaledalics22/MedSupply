# Step 3.2.1 - Smart Search Integration Verification and Corrections

## 1. Admin Offers Management used the new RPC?
No. Before this step the screen queried `product_offers` directly through `supabase` (no search, no filters, no total count); `searchAdminProviderOffersAsync` existed but no UI called it. Admin Products Overview already used `search_admin_catalog_products` via `getAdminProductOverviewAsync`.

## 2. Integration corrections
- [admin_offers_management_layout/index.tsx](../src/app/layouts/admin_offers_management_layout/index.tsx): now calls `iocContainer.getDatabase().searchAdminProviderOffersAsync` only (no direct Supabase/RPC in UI). Added debounced search box, filter panel (provider type, stock, availability, sort) reusing the Products Overview components/keys, request-id stale-response guard, page reset on any search/filter/sort/refresh change, duplicate-key guard on pagination, Arabic product name display. Card layout, provider tap, and `onOfferSelected(providerId, productId)` navigation are unchanged. Loading no longer unmounts the search box.
- [data_types.ts](../src/app/models/data_types.ts): `SearchOffer.imageUrl?` added; [supabase_database.ts](../src/app/models/supabase_database.ts) maps `image_url` (cards need it).
- `searchCatalogProducts` / `searchEligibleOffers` adapters: `hasMore` was computed as `rows.length > limit` while requesting exactly `limit` rows, so it was always false (pagination broken). Now derived from `total_count`, and `totalCount` is returned. Mock fallbacks return `totalCount: 0`. IoC registration was already correct; no legacy fallback bypasses the RPCs.

## 3. Migration defects found and fixed (migration rewritten, still unapplied)
Static review of the prepared migration found errors that would have failed on apply or at runtime:
- Generated columns used `concat_ws` / enum-to-text casts (not immutable) -> would fail. Replaced by plain columns maintained by `BEFORE INSERT OR UPDATE` triggers on `products` and `providers`.
- Normalizer used `'\\s+'` (literal backslash) and removed Arabic diacritics only by turning them into spaces (splitting words) and relied on `[:alnum:]` (locale dependent). Now strips tashkeel/tatweel explicitly, maps Alef/Yeh/Heh/digits, and replaces only explicit ASCII/Arabic punctuation ranges.
- `search_catalog_products` had `end;` instead of `end if;`, referenced non-existent `c.product_id`, and `available_offer_count` / `available_offers` columns that do not exist on `products`. Rebuilt with the offer data from the deployed 202612140001 version (stock `NULL` or `> 0`).
- `search_path = ''` functions called `similarity()` / `%` unqualified -> now `pg_catalog, extensions, public` where pg_trgm is used.
- Redundant offer indexes removed (PK `(provider_id, product_id)` and `product_id` index exist).

## 4. Normalized data synchronization
Trigger-maintained columns: products (`search_name`, `search_arabic_name`, `search_other`, `search_text`, `search_vector`) and providers (`search_name`, `search_text`, `search_vector`). Triggers fire on every insert and update, so name, Arabic name, strength, dosage, package size, barcode, uses, category, description, provider name, and provider type changes (and direct tampering with search columns) are always re-derived. Existing rows are backfilled through the triggers with the `updated_at` triggers temporarily disabled. Not executed against any database.

## 5. Short queries
Queries under 3 normalized characters use only word-prefix full-text matching (`search_vector @@ 'tok':*`, GIN). Trigram `LIKE`/`<%` conditions apply only from 3 characters. Offer searches use `UNION` of product-matched and provider-matched keys (index-driven) instead of an `OR` across joined tables; `plan_cache_mode = force_custom_plan` keeps `v_search is null` branches constant-folded. Remaining limit: a 1-2 character query can still match very many rows, and exact `total_count` requires visiting all matches.

## 6. Ranking, filtering, pagination
- Score tiers: exact 100, prefix 80, word-start 70, substring in name 60, all tokens 45, substring anywhere 40, fuzzy (word-similarity) <20; +5 when a name match also matches other fields. Arabic and English use the same normalized pipeline. Provider scores are 0.6x; offer relevance = greatest(product, provider) (+5 when both match).
- Ordering: relevance bucket (`floor(score/20)`) first, then explicit sort (price/discount/stock), then score, name, provider/product ids (deterministic). Default `name` sort with a search keeps pure relevance order.
- Filters apply before ranking; `row_number()` and `count(*) over ()` run after filtering over all matches, so pagination follows global ranking and `total_count` is the full match count.
- Admin catalog offer filters (provider type, availability, stock) are now evaluated against a single offer using `getStockStatus` semantics (available: `NULL` or > 5; low: 1-5; out: unavailable or 0). This is stricter than the earlier independent-EXISTS draft and changes which "available" products are listed.
- Multiple offers per product remain separate rows.

## 7. Tests
None added. The repository has no test framework or test architecture, and project instructions prohibit creating test files and running test suites. No PostgreSQL is available in this environment, so SQL behavior (normalization, triggers, ranking, filters, pagination) is untested. Suggested manual fixtures: Arabic Alef/diacritics/tatweel, "paracetmol" typo, name+strength, uses/category, provider name/type, two offers for one product, 1-2 character queries.

## 8. TypeScript
`./node_modules/.bin/tsc --noEmit`: no diagnostics.

## 9. Files modified
- supabase/migrations/202612170001_postgres_search_engine.sql (rewritten, unapplied)
- src/app/layouts/admin_offers_management_layout/index.tsx, styles.ts
- src/app/models/data_types.ts, supabase_database.ts, database.ts

## 10. Unverified
No `EXPLAIN (ANALYZE, BUFFERS)` was run; no performance claim is made. Unverified: migration executes cleanly, `<%` GIN index usage, `\uXXXX` regex escapes, `to_tsvector('simple')` tokenization of Arabic under the deployed locale, `pg_trgm` schema resolution on Supabase. The migration remains unapplied; `database_schema.json` is unchanged.

## New translation keys
None (all keys reused from Products Overview).
