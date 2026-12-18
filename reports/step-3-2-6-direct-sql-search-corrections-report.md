# Step 3.2.6 - Direct SQL Search Corrections

## Implementation

### 1. Explicit Admin sorting
Both Admin RPC signatures now include `p_sort_explicit boolean default false`:
- `search_admin_catalog_products(..., p_sort text, p_sort_explicit boolean, p_limit integer, p_offset integer)`
- `search_admin_provider_offers(..., p_sort text, p_sort_explicit boolean, p_limit integer, p_offset integer)`

The application adapters pass `sortExplicit`; both Admin layouts track whether a sort chip was selected. Defaults are no explicit sort:
- Catalog: no search -> name; search -> relevance, then name.
- Offers: no search -> `updated_at DESC`; search -> relevance, then `updated_at DESC`.

When `p_sort_explicit = true`, the SQL ranking makes the selected sort primary and relevance secondary. Name, price, discount, stock and Updated sort expressions include deterministic product/provider/id tie-breakers.

The `coalesce(p_sort, 'updated')` inconsistency is corrected for Admin Offers; Catalog uses `name`.

### 2. Short provider matching
Providers now maintain `search_provider_type` in the provider trigger. A C-collation B-tree index is created on `(search_provider_type collate "C", id)`. `medsupply_search_short_provider_ids` matches distinct provider IDs using prefixes for both provider name and provider type and excludes deleted providers.

### 3. Short product matching
Products maintain dedicated normalized fields for name, Arabic name, strength, dosage, package size, barcode, uses, category and description. C-collation B-tree indexes are created for each field. The short product helper unions distinct IDs from all nine prefix searches and keeps the 2,000-product threshold.

### 4. Backfill
The migration no longer uses `UPDATE ... SET name = name`. It targets rows whose dedicated search fields differ from normalized source fields. It disables only the verified `products_set_updated_at` and `providers_set_updated_at` triggers around backfill and re-enables them in the same transaction. Other triggers are not disabled. The dedicated BEFORE INSERT/UPDATE triggers continue maintenance after migration. The whole migration remains one transaction, so trigger enable/disable and backfill roll back together on failure.

The source snapshot explicitly verifies both timestamp trigger names. Live trigger state remains deployment-unverified.

### 5. Stock and availability
The stock predicates remain independent:
- available: `stock_quantity IS NULL OR stock_quantity > 5`
- low: `stock_quantity BETWEEN 1 AND 5`
- out: `stock_quantity = 0`

Availability remains independent: `is_available = true` or `false`. Catalog EXISTS and aggregate expressions evaluate provider type, stock and availability against the same qualifying offer row.

### 6. Broad queries
The 2,000 product, 200 provider and 20,000 offer limits remain. Candidate helpers use complete distinct prefix candidate sets and raise SQLSTATE `54000` with `SEARCH_QUERY_TOO_BROAD` instead of truncating. The existing adapter and UI handling remains compatible.

## RPC and application propagation

Updated SQL signatures and `DROP/CREATE`, execute privileges and adapter RPC arguments are consistent with `p_sort_explicit boolean`. Admin callers pass `sortExplicit`. Pharmacist function signatures are unchanged.

## Migration locks
All DDL remains in one transaction. Column additions, backfill and GIN/B-tree index creation can create write locks or high WAL/maintenance cost on populated tables. No `CREATE INDEX CONCURRENTLY` is used; that cannot be placed inside this transaction workflow until the migration runner and Supabase support are verified.

## Validation
`./node_modules/.bin/tsc --noEmit` completed with no output/diagnostics.

## Remaining assumptions
- SQL execution remains unverified; no PostgreSQL/Supabase database was used.
- Live `products.image_url`, exact deployed column state, pg_trgm schema and RPC signatures remain deployment assumptions.
- Live trigger definitions and whether the exact timestamp trigger names remain installed need deployment verification.
- No `EXPLAIN (ANALYZE, BUFFERS)` evidence exists.

## Modified files
- `MedSupply/supabase/migrations/202612170001_postgres_search_engine.sql`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/admin_product_overview_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/index.tsx`
- `MedSupply/reports/step-3-2-6-direct-sql-search-corrections-report.md`

The migration remains unapplied. The deployed database and `database_schema.json` were not changed. `i18n.ts` was not modified.
