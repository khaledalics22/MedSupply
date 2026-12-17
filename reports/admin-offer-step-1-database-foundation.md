# Admin Offer Bulk Import — Step 1 Database Foundation

## Status

Prepared for review only. No SQL was applied, no database object was changed, and no database schema snapshot was updated.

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

Added bulk offer row/result types and Supabase RPC methods for the two RPC contracts. Existing UI-facing stock fields remain numeric in this step to avoid starting the Excel/UI implementation scope. Supabase mapping of some direct offer reads still uses numeric fallback values; no UI unlimited-stock representation was implemented.

## Validation result

- Final `./node_modules/.bin/tsc --noEmit` validation passed with no errors.
- The migration remains unapplied and `database_schema.json` remains unchanged.

## Important review items

1. The migration's dynamic RPC redefinition approach should receive a live migration syntax/behavior review before approval.
2. Live deployed RPC signatures and deployed column state must be verified with privileged database access before application.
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

## Final validation

- `./node_modules/.bin/tsc --noEmit` passed with no errors.
- No SQL was applied.
- `database_schema.json` remains unchanged.
- No Excel parser, file picker, UI screen, matching logic, or dependencies were added.

## Remaining limitations

- Live deployed SQL syntax and exact deployed function source formatting remain unverified without privileged database access.
- PostgreSQL exact function identity and dynamic source text should be smoke-tested in an approved review environment before SQL application.

## Remaining concerns

- Privileged live deployed SQL validation is still required to confirm function source formatting because dynamic verification relies on exact deployed source fragments.
- The migration should be syntax-checked and exercised transactionally in a review environment before approval.
- Additional deployed stock predicates or checkout/restoration paths not present in migration source cannot be confirmed until deployed RPC inspection is available.
- `database_schema.json` remains unchanged and will be updated only after approved SQL is successfully applied.

## Remaining approval

SQL application and any subsequent database RPC correction require explicit approval. This step stops at migration and integration preparation pending review.
