# Mandatory Database-Side Search Architecture

## Status

Implemented a versioned PostgreSQL/Supabase search migration and routed the existing application search abstractions through ranked database RPC operations. The migration was not applied to the live database.

## Migration

File: `MedSupply/supabase/migrations/202612170001_postgres_search_engine.sql`

The migration provides:

- `pg_trgm` extension setup.
- Dedicated `medsupply_search_normalize(text)` SQL normalization for English and Arabic text.
- Shared `medsupply_product_search_score(text,text)` relevance scoring.
- Stored normalized/search text and `tsvector` representations on `products`.
- Stored normalized/search text and `tsvector` representations on `providers`.
- GIN trigram indexes for product and provider search text.
- GIN full-text indexes for product and provider search vectors.
- Provider/product offer indexes for join and deterministic retrieval.

Arabic normalization explicitly handles:

- Tatweel.
- Alef variants.
- Hamza variants used in `ؤ` and `ئ`.
- Alef Maksura.
- Taa Marbuta.
- Arabic-Indic and Persian-Indic digits.

## Database functions

Replaced existing ranked search RPC surfaces:

- `search_catalog_products(p_search,p_limit,p_offset)`
- `search_eligible_offers(p_search,p_limit,p_offset)`

Added:

- `search_admin_catalog_products(p_search,p_category,p_provider_type,p_stock,p_availability,p_sort,p_limit,p_offset)`
- `search_admin_provider_offers(p_search,p_provider_id,p_provider_type,p_category,p_stock,p_availability,p_sort,p_limit,p_offset)`

The catalog and eligible-offer RPCs share the same product normalization and relevance logic. Offer search combines normalized product and provider search representations, and provider name/type matching is included. Results remain separate per `(provider_id, product_id)` offer row.

## Search execution order

Each RPC:

1. Normalizes the query once.
2. Uses trigram/full-text/substring candidate matching in SQL.
3. Calculates relevance scores.
4. Applies category/provider/stock/availability filters.
5. Applies relevance and selected sort ordering.
6. Applies deterministic provider/product/name tie-breaking.
7. Calculates `count(*) over ()` total count before pagination.
8. Applies `LIMIT/OFFSET` and returns only the requested page.

No complete catalog or offer table is downloaded by the application for these operations.

## Application integration

Modified:

- `MedSupply/src/app/models/supabase_database.ts`
  - Catalog search now uses the ranked RPC page and returned `total_count`.
  - Eligible offer search now uses only `search_eligible_offers`; the legacy offer fallback was removed.
  - Admin product overview now calls `search_admin_catalog_products` instead of building search results from full table queries.
  - Added the `searchAdminProviderOffers` RPC adapter.
- `MedSupply/src/app/models/ioc_container.ts`
  - Added `searchAdminProviderOffersAsync` routing.
- `MedSupply/src/app/models/database.ts`
  - Added the typed Admin provider-offer search method and mock fallback.
- `MedSupply/src/app/models/data_types.ts`
  - Added optional database `totalCount` fields to catalog and offer pages.

The UI keeps the existing 300 ms debounce and latest-request protection. No mobile-side relevance ranking or catalog/offer-table downloading was added.

## Security

The RPCs retain authorization checks:

- Catalog and eligible-offer search require Admin or approved Pharmacist access.
- Pharmacist offer/catalog access remains restricted by profile area and provider delivery coverage.
- Admin catalog/provider-offer RPCs require `medsupply_require_admin()`.
- Search RPC execution is revoked from `PUBLIC`, `anon`, and `authenticated`, then granted to `authenticated`.
- Existing SECURITY DEFINER RPC conventions retain `set search_path = ''` and explicit authorization checks.

## Performance validation

No live or representative Supabase/PostgreSQL test database was available, so no `EXPLAIN (ANALYZE, BUFFERS)` measurements or execution times can be reported truthfully.

Expected index usage:

- Short exact/partial queries use normalized trigram GIN indexes and full-text GIN indexes.
- Queries of at least 3 normalized characters use trigram candidate matching.
- Very short and exact queries remain useful through substring and full-text matching rather than expensive broad fuzzy scoring.
- Provider/offer joins use provider/product indexes plus existing offer ordering/index constraints.

Sequential scans cannot be reported or ruled out without query-plan access.

## Validation

- Migration/source SQL created and reviewed.
- TypeScript validation was run, but it is currently blocked by remaining workspace diagnostics reported in the final limitations.
- No migration was applied.
- No live Supabase query plan or representative dataset was available.

## Remaining limitations

- No live database access was used to apply or validate the migration.
- No `psql`/safe test database was available for `EXPLAIN (ANALYZE, BUFFERS)`.
- Existing workspace TypeScript diagnostics may remain in unrelated and legacy database abstraction methods.
- The migration must be applied and `database_schema.json` refreshed only after an approved deployed database change is successfully applied.
