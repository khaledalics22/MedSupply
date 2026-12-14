# Admin Offer Bulk Import — Step 1 Database Foundation

## Status

Migration `202612140001_nullable_offer_stock_bulk_rpcs.sql` has been successfully applied to the deployed Supabase database according to the current deployment update.

## Files prepared

- `MedSupply/supabase/migrations/202612140001_nullable_offer_stock_bulk_rpcs.sql`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- This report.

## Migration coverage

The prepared migration includes:

- Nullable `product_offers.stock_quantity` with a constraint allowing `NULL` or a non-negative integer.
- The migration intentionally preserves existing `0` values and does not convert them to `NULL`.
- Updated offer guard behavior:
  - `NULL` means unlimited stock.
  - Positive values are finite stock.
  - `0` forces `is_available = false`.
  - Negative values are rejected.
- Updated `create_offer`, `set_offer_stock`, and `set_offer_availability` behavior.
- Atomic Admin RPCs:
  - `bulk_upsert_provider_offers(uuid, jsonb)`
  - `bulk_replace_provider_offers(uuid, jsonb)`
- Provider active/non-deleted validation, full input validation, duplicate product rejection, deterministic offer locking, and replacement deletion/references behavior.
- Return counts for inserted, updated, deleted, retained, unavailable, unchanged, and rejected rows.
- Execution privileges restricted to `authenticated` and revoked from `PUBLIC` and `anon`.

## Stock-dependent logic prepared

The migration attempts to update existing stock predicates and order arithmetic for unlimited stock:

- Eligible offer predicates include `stock_quantity IS NULL OR stock_quantity > 0`.
- Checkout finite-stock checks must ignore `NULL` stock and only compare positive/finite stock.
- Checkout decrements must affect only finite stock.
- Rejection/cancellation restoration must affect only finite stock and must leave `NULL` stock unchanged.
- Existing zero-stock offers remain unavailable through the guard and continue to be ineligible.

The migration also prepares stock-aware filtering in existing pharmacist search, catalog, alternative, and category RPCs.

## Application integration

Added bulk offer row/result types and Supabase RPC methods for the two RPC contracts. Existing stock mappings preserve `NULL` as `null`, and checkout validation remains NULL-safe. No unlimited-stock UI presentation or Excel/UI implementation was added.

## Validation result

- Final `./node_modules/.bin/tsc --noEmit` validation passed with no errors.
- The deployed migration application is confirmed by the deployment update.
- `database_schema.json` remains unchanged because authoritative deployed access was unavailable.

## Important review items

1. The migration's dynamic RPC redefinition approach should receive a live migration syntax/behavior review before approval.
2. Live deployed RPC signatures and deployed column state require privileged database access for authoritative snapshot verification.
3. Additional stock comparisons outside the migration source should be verified against the deployed database because the live database may differ from migration files.
4. The `bulk_replace_provider_offers` implementation is designed to delete unreferenced absent offers and retain/disable referenced absent offers.
5. Historical order and order-item snapshots are not modified.

## Translation keys

No translation keys or `MedSupply/src/app/i18n.ts` entries were changed.

## Migration fixes

- Replaced malformed stock parsing control flow with complete `if/elsif/else/end if` blocks in both bulk RPC passes.
- The shared offer locker now rejects inactive or deleted providers before offer stock or availability updates.
- Direct stock and availability RPCs use the lifecycle-aware locker, and stock updates cannot enable zero stock or bypass provider status.
- Dynamic read-RPC and order-RPC redefinitions now fail the migration if source functions or exact source fragments are missing.
- Dynamic replacements verify that stock predicates and NULL guards were actually produced before execution.

## Final Step 1 corrections

- `set_offer_stock` no longer performs a separate provider join lock. It now uses only `medsupply_lock_offer`, which locks the provider with `FOR SHARE` and the offer with `FOR UPDATE`, while validating active/non-deleted lifecycle status.
- The shared locker ordering is consistent with bulk provider-offer locking and existing provider lifecycle/provider-first locking conventions.
- `create_order` dynamic redefinition now verifies the insufficient-stock fragment, the finite decrement fragment, and the decrement target fragment. The resulting function must contain the `stock_quantity IS NOT NULL` checks for both insufficient stock and decrementing; missing or ungarded replacements abort the migration.
- `medsupply_release_order` review preserved `v_items` as the count of all order items. A separate `v_finite_items` count now controls finite-stock restoration validation, preventing unlimited-stock items from changing restoration row-count semantics.
- Dynamic restoration replacement verifies the complete item-count statement, finite-item count, increment statement, restoration target, and final row-count comparison before executing the redefined function.
- Unlimited-stock items are excluded from both decrement and restoration updates. Finite stock is decremented and restored only when `stock_quantity IS NOT NULL`.
- Existing zero-stock values remain unchanged and unavailable; no existing zero value is converted to `NULL`.

## Final migration corrections

- Read-RPC stock predicates are now verified by replacing the standalone `and o.stock_quantity > 0` form and checking that the original form is absent from the resulting function while the nullable expression is present.
- `medsupply_lock_offer(uuid, uuid)` now has direct execution revoked from `PUBLIC`, `anon`, and `authenticated`; its public callers remain authorized entry-point RPCs.
- Supabase and application mappings preserve `stock_quantity IS NULL` as `null`; finite values remain numbers and no application mapping uses `?? 0` for database stock.
- Dynamic read, checkout, and restoration functions resolve exact signatures and abort if missing or ambiguous.
- Bulk Replace rejects empty offer arrays before provider locking or mutations.
- Existing UI stock assumptions now have focused NULL-safe guards, with unlimited stock not treated as out of stock and finite-only limits applied where appropriate.

## Final convergence status

All five requested corrections are now complete in the prepared implementation:

1. Read-RPC predicate replacement verifies exactly one original predicate, then verifies the original predicate is absent and one nullable replacement is present before executing the redefined function.
2. `medsupply_lock_offer(uuid, uuid)` is revoked from `PUBLIC`, `anon`, and `authenticated`; authorized security-definer entry points retain internal calls.
3. Existing-stock mappings preserve `NULL` as `null`; no stock mapping in the affected application code uses `?? 0` as a NULL-to-zero fallback. Checkout validation now also models `currentStock` as `number | null`.
4. Dynamic read, checkout, restoration, and bulk RPC updates resolve exact `pg_get_function_identity_arguments` signatures and reject missing or ambiguous matches.
5. `bulk_replace_provider_offers` rejects null, non-array, and empty offer arrays with clear validation errors, and the application guard rejects empty arrays before an RPC call.

### Files actually changed in final convergence

- `MedSupply/supabase/migrations/202612140001_nullable_offer_stock_bulk_rpcs.sql` — corrected read-RPC predicate verification text.
- `MedSupply/src/app/models/data_types.ts` — changed checkout validation `currentStock` to `number | null`.
- `MedSupply/src/app/models/supabase_database.ts` — preserved nullable alternative-offer stock and rejected empty replacement arrays in the application integration.
- This report.

## Targeted SQL repair and convergence

### Five patches completed

1. **Checkout stock handling:** The dynamic `create_order` block now replaces the insufficient-stock check with `stock_quantity IS NOT NULL`, replaces the decrement with a finite-stock guard, rejects either original unguarded statement, verifies the resulting function, and executes `v_updated` with `EXECUTE v_updated`.
2. **Bulk upsert provider validation and locking:** The RPC now directly locks the selected provider with `FOR UPDATE`, rejects missing providers, and rejects deleted or inactive providers before input and offer locking. Existing offer rows are locked afterward provider-first. Input validation, duplicate detection, atomicity, and return counts are preserved.
3. **Bulk RPC ACLs:** Both bulk RPCs explicitly revoke execution from `PUBLIC` and `anon`, then grant `EXECUTE` to `authenticated`. Internal RPC authorization remains enforced by `medsupply_require_admin()`.
4. **Order stock restoration:** The dynamic `medsupply_release_order` repair preserves `v_items` as the original total-order-item count, adds a separate finite-stock item count, restores only offers whose `stock_quantity IS NOT NULL`, compares the restored row count with the finite count, verifies the replacement, and executes `v_updated`.
5. **Transaction closure:** The migration has one opening `BEGIN;` and one final `COMMIT;`, with no duplicate transaction boundary. Procedural blocks are closed with `END; $$;` in the final SQL.

### Files changed

- `MedSupply/supabase/migrations/202612140001_nullable_offer_stock_bulk_rpcs.sql`
- `MedSupply/reports/admin-offer-step-1-database-foundation.md`

No application files were changed in this repair pass.

### Validation performed

- Focused SQL section review confirmed provider-first locking in the actual bulk upsert function.
- The migration contains exactly one `BEGIN;` and exactly one final `COMMIT;`.
- Checkout and restoration dynamic blocks verify source fragments and execute their verified redefinitions.
- Both bulk RPC privilege statements explicitly revoke `PUBLIC` and `anon` and grant `authenticated`.
- No PostgreSQL SQL parser/client was available in the environment (`psql` was not installed), so SQL execution parsing remains unavailable.
- The migration is already applied to the deployed database; this snapshot-refresh task changed no database objects or data.
- `database_schema.json` was not updated.
- No application compile was required because no application files changed.

### Remaining limitation

Live PostgreSQL syntax and deployed function behavior remain unverified until approved execution in a local review database or privileged review environment.

## Complete migration review and correction

### Identified and corrected issues

- The offer trigger now enforces active/non-deleted provider lifecycle whenever `is_available` is true, rather than only for inserts or transitions from unavailable.
- The bulk upsert function directly validates and locks the provider before validating offers and locking existing offer rows.
- The bulk replace function rejects empty arrays and uses provider-first locking followed by existing-offer locking.
- Redundant and unsafe dynamic existence-rewrite blocks for nonexistent or already-hardened functions were removed.
- The checkout dynamic rewrite now executes the verified `CREATE OR REPLACE FUNCTION` text and guards insufficient stock and decrement statements with `stock_quantity IS NOT NULL`.
- The release-order dynamic rewrite preserves the total order-item count separately from a finite-stock item count and executes an exact finite-stock restoration statement.
- Both bulk RPCs explicitly revoke `PUBLIC`, `anon`, and `authenticated`, then grant `EXECUTE` only to `authenticated`.
- The helper `medsupply_lock_offer(uuid, uuid)` remains revoked from direct roles while security-definer entry points retain internal access.
- Dynamic read-RPC, checkout, and restoration rewrites verify exact signatures and source fragments and abort on missing or ambiguous matches.

### Remaining static review concerns

- Live deployed function definitions can differ from migration-history definitions. The remaining dynamic rewrites intentionally abort unless exact source fragments and exact signatures are present.
- No live SQL parser or PostgreSQL server was available. Docker was not started or modified.
- No deployed database tests were executed.
- No data integrity, concurrency, or permission behavior was claimed as live-tested.

### Modified files

- `MedSupply/supabase/migrations/202612140001_nullable_offer_stock_bulk_rpcs.sql`
- `MedSupply/reports/admin-offer-step-1-database-foundation.md`

No application files were changed in this migration review.

### Validation

- Static whitespace/diff validation passed.
- The migration contains one opening `BEGIN;` and one final `COMMIT;` in the reviewed file.
- Unsafe dynamic bulk/existence rewrite blocks were removed.
- The snapshot-refresh task executed no SQL and made no database changes.
- `database_schema.json` was not updated.
- No Excel/UI implementation or dependency changes were made.

## Final status

Isolated PostgreSQL validation passed for the migration and core SQL/ACL tests. Live deployed-schema verification remains unavailable without privileged access.

## Deployed schema refresh result

The authoritative deployed schema could not be queried in this workspace.

Missing access:

- No `SUPABASE_URL`, `SUPABASE_DB_URL`, or `DATABASE_URL` environment variable.
- No Supabase service-role key or Supabase access token.
- No PostgreSQL connection string or local `.pgpass` credential.
- No Supabase CLI or PostgreSQL client credential configuration.

The public project connectivity endpoint was reachable, but it does not provide privileged schema introspection. `database_schema.json` remains unchanged and is not claimed synchronized with the deployed database.
