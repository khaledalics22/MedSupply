# Step 3.2.3 - Short-Query Correctness and Regression Review

## 1. Final short-query strategy
Queries under 3 normalized characters use no trigram, fuzzy or full-text matching. The helper functions `medsupply_search_short_product_ids` / `medsupply_search_short_provider_ids` return the COMPLETE set of name / Arabic-name / provider-name prefix matches through the C-collation btree indexes. Filtering, ranking, sorting, `count(*) over()` and pagination then run exactly as for long queries, so `total_count` is exact and `hasMore` is correct.

## 2. Arbitrary candidate exclusions
The 200 products / 20 providers / 50 offers caps are removed. Instead, a prefix that matches more than 2000 products, 200 providers, or 20000 offers makes the RPC raise SQLSTATE `54000` (`SEARCH_QUERY_TOO_BROAD`). Nothing is truncated: results are either complete or explicitly refused. The adapters (`getAdminProductOverview`, `searchAdminProviderOffers`, `searchCatalogProducts`, `searchEligibleOffers`) convert that error into an empty page with `queryTooBroad: true`; the two Admin screens show "Search is too broad. Type at least 3 characters." Pharmacist UI was not modified, so a too-broad Pharmacist short query currently looks like an empty result. Trade-off: very broad 1-2 character searches return no list until another character is typed; short queries match name prefixes only (not later words).

## 3. Default sorting
- Admin Offers: new default sort `updated` (`updated_at DESC`, then provider_id, product_id), restored for empty search with no explicit sort. Search active + default: relevance first, then `updated_at`. Explicit sort (name, price, discount, stock): selected sort primary, relevance secondary. A "Recently updated" chip was added; Clear resets to it. Types accept `'updated'`; adapter default is `'updated'`.
- Products Overview: unchanged (default `name`; relevance first when searching; explicit sorts primary).

## 4. `supabase_database.ts` restoration review
Working tree vs staged diff: restored methods are `hydrateOrders` (private), `getEligibleStorePage`, `getEligibleManufacturerPage`, `getOfferByProviderProduct`, `bulkUpsertProviderOffers`, `bulkReplaceProviderOffers`. The diff against the staged file shows no hunk in that region, so they are byte-identical to the staged version, and `tsc` confirms the `ioc_container.ts` / abstraction call signatures. The only differences from the staged file are the Step 3.2-onward search changes: RPC-based `getAdminProductOverview` (legacy overview removed), `searchCatalogProducts` / `searchEligibleOffers` (`total_count`-based `hasMore`, legacy `list_eligible_offers` fallback removed), new `searchAdminProviderOffers`, `imageUrl` mapping, and this step's too-broad handling. No Git staging, reset or commit was performed. Note: `getAdminProductOverview` now returns empty `storeNames`/`manufacturerNames` (Step 3.2 design) - pre-existing, not changed here.

## 5. Regression checks (by code reading and `tsc`)
- Products Overview -> `getAdminProductOverviewAsync` -> `search_admin_catalog_products`; Offers Management -> `searchAdminProviderOffersAsync` -> `search_admin_provider_offers`; no UI-level RPC calls.
- Filters, stock (NULL/>5, 1..5, 0) and availability semantics, and ordering/tie-breaks unchanged from Step 3.2.2; pagination uses a single global `row_number()`.
- Latest-request guard (`requestIdRef` / `active`) and page reset intact in both screens; offer card fields and `onOfferSelected` / `onProviderSelected` unchanged.
- Pharmacist RPC signatures (`search_catalog_products(text,int,int)`, `search_eligible_offers(text,int,int)`) unchanged.
No runtime checks were performed.

## 6. TypeScript
`./node_modules/.bin/tsc --noEmit`: no diagnostics.

## 7. Files modified
- supabase/migrations/202612170001_postgres_search_engine.sql
- src/app/models/supabase_database.ts, database.ts, ioc_container.ts, data_types.ts
- src/app/layouts/admin_offers_management_layout/index.tsx
- src/app/layouts/admin_product_overview_layout/index.tsx

## 8. Remaining unverified
All SQL execution (syntax, index use of C-collation prefix scans, `unnest`/`= any()` plans, `U&` literals, triggers/backfill, Arabic tokenization), the 2000/200/20000 thresholds (chosen, not measured), and runtime UI behavior. No tests were created or run (project rules). The migration remains unapplied; `database_schema.json` and `i18n.ts` are untouched.

## Proposed translation keys (not added; text currently inline)
- searchTooBroad: "Search is too broad. Type at least 3 characters." / "البحث واسع جدًا. اكتب 3 أحرف على الأقل."
- sortRecentlyUpdated: "Recently updated" / "الأحدث تحديثًا"

---

# Step 3.2.4 - Pharmacist Broad-Query Handling and Final SQL Review

## Pharmacist Search Center
- `search_layout/unified_search.tsx` now reads `queryTooBroad` from Offers, Products and Alternatives fallback Catalog results. Alternatives reached from a selected source call a separate RPC and do not use a short text query.
- A rejected broad query clears its arrays and pagination, sets `queryTooBroad`, and disables pagination. It renders a distinct localized-state message instead of the normal no-results state; normal loading, error/retry and data modes remain unchanged.
- Mode/query/clear/refresh operations reset the state. The existing request-id guard remains authoritative, preventing stale broad-query responses from replacing newer requests.

## Adapter error handling
All four search adapters now use `isSearchQueryTooBroad(error)`: it accepts only SQLSTATE `54000`, or `P0001` when PostgreSQL/PostgREST exposes that wrapper code, together with the explicit `SEARCH_QUERY_TOO_BROAD` marker in message/details/hint. Unrelated 54000 errors or P0001 errors without the marker remain normal errors. `searchEligibleOffers` uses `rpcResult.error`; the other RPC calls use their returned `error` objects.

## Final migration static findings
- RPC signatures, return types and existing table columns are consistent with the prepared migration except that SQL execution is not validated. Admin Offers defaults to `updated`; Admin Catalog defaults to `name`; Pharmacist signatures remain unchanged.
- Trigger/backfill source fields are re-derived on every product/provider insert/update. Existing-row backfill uses `name = name`; search, guard and updated-at trigger interaction remains deployment-untested.
- C-collation btree indexes support only a C-collation prefix expression exactly matching `search_name collate "C" like p || '%'`; Arabic normalization occurs before that. Trigram/FTS branches remain only for 3+ characters.
- Authorization: Admin RPCs call `medsupply_require_admin`; Pharmacist RPCs require Admin or approved Pharmacist and apply delivery coverage for Pharmacist callers. Helper functions are revoked from public/anon/authenticated, because the RPC functions remain the public entry points.
- Search return types include `relevance` and `total_count`; existing deployed table names and enums are assumed but not SQL-executed. `image_url` and `category` references remain deployment assumptions.
- `SECURITY DEFINER` search paths include `pg_catalog, extensions, public` for trigram functions and an empty path for internal functions. pg_trgm operator resolution is still deployment-sensitive.
- Broad 1-2 character queries return complete prefix matches or a 54000 rejection: 2000 products, 200 providers, 20000 offers. The thresholds are explicit and unmeasured.
- Ranking, filtering and row numbering are static-review findings only; no PostgreSQL EXPLAIN or SQL execution was performed.

## TypeScript
`./node_modules/.bin/tsc --noEmit`: no diagnostics.

## Step 3.2.4 modified files
- `src/app/layouts/search_layout/unified_search.tsx`
- `src/app/models/supabase_database.ts`
- `supabase/migrations/202612170001_postgres_search_engine.sql`
- `reports/step-3-2-3-short-query-correctness-report.md`

## Unresolved and confirmation
No PostgreSQL/Postgres CLI or disposable database environment was available. The migration was not applied, no deployed database or schema object was changed, and `database_schema.json` remains unchanged. `i18n.ts` was not modified. Required keys: `searchTooBroad` English and Arabic, plus `sortRecentlyUpdated` if a sort chip is desired:
- `searchTooBroad`: "Search is too broad. Type at least 3 characters." / "البحث واسع جدًا. اكتب 3 أحرف على الأقل."
- `sortRecentlyUpdated`: "Recently updated" / "الأحدث تحديثًا"
