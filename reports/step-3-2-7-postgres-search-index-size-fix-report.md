# Step 3.2.7 - PostgreSQL Search Index Size Fix

## Migration correction

The migration previously created 11 C-collation B-tree indexes over complete normalized text values. This included:
- Product: `search_name`, `search_arabic_name`, `search_strength`, `search_dosage`, `search_package_size`, `search_barcode`, `search_uses`, `search_category`, `search_description`
- Provider: `search_name`, `search_provider_type`

Those indexes could index arbitrarily long text and exceeded btree's maximum row size for a long `search_uses` value.

The migration now recreates each affected index as a bounded expression index:

`(left(search_field, 2) collate "C", id)`

Provider and product short-query predicates use the exact same expression:

`(left(field, 2) collate "C") like p_query || '%'`

## Short-query completeness

Only queries shorter than three normalized characters use these indexes. For a one-character query, the expression indexes compare the first character of the two-character left-prefix. For a two-character query, they compare the complete normalized prefix. No candidates are truncated by prefix indexing; the helper still unions distinct IDs and applies the existing 2,000-product or 200-provider threshold.

The offer short-query limit remains 20,000 offers and the broad-query error remains `SEARCH_QUERY_TOO_BROAD` / SQLSTATE `54000`.

## Index scan suitability

The expression and predicate are textually identical, both use C collation, and include only a two-character expression plus bounded UUID `id`. The same expression on both sides avoids indexing arbitrary text in the btree key. This is static SQL review only; no `EXPLAIN` plan was run.

Long-query behavior remains unchanged: trigram GIN indexes and `search_vector` GIN indexes continue to be used for the existing 3+-character search branches. No MD5 or hash indexes are used.

## SQL review note

The migration remains inside one transaction. Dropping and recreating the same-named C expression indexes can still require normal write locks in the migration transaction. No concurrent index operation was added because `CREATE INDEX CONCURRENTLY` cannot be used inside a transaction and this project's migration execution workflow was not verified.

## Validation

`./node_modules/.bin/tsc --noEmit` completed with no output/diagnostics.

No SQL was executed and no database object was changed.

## Files modified

- `MedSupply/supabase/migrations/202612170001_postgres_search_engine.sql`

No application source file was changed in this step.

The migration remains unapplied. `database_schema.json` and `i18n.ts` remain unchanged.
