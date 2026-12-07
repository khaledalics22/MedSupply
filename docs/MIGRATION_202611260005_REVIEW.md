# Migration 202611260005 — Rejected Order Stock Restoration Review

## Status

Prepared for review only. No SQL has been executed and no database records or application code have been changed.

## Migration

`MedSupply/supabase/migrations/202611260005_restore_rejected_order_stock.sql`

## Purpose

Updates rejection behavior so that rejecting a pending order restores every persisted order item quantity to the corresponding `provider_products` row.

The migration also:

- Normalizes existing rejected test orders.
- Updates the stock-deduction consistency constraint.
- Replaces only `public.reject_order(uuid)`.
- Leaves `approve_order` and `complete_order` unchanged.

## Constraint update

The migration first drops `orders_stock_deducted_status_consistent`, because the backfill must set rejected orders to `stock_deducted = false`.

After the backfill, it restores the replacement constraint:

- Rejected: `stock_deducted = false`.
- Pending, approved, completed: `stock_deducted = true`.

## Backfill behavior

Existing rejected orders with `stock_deducted is true` are candidates for one-time restoration.

For each candidate order:

1. Its persisted `order_items` are locked only through the normal order-item read used to aggregate quantities.
2. Product quantities are summed deterministically by product ID.
3. Missing product IDs or deleted/missing products are rejected by the migration.
4. Affected product rows are locked by product ID.
5. Stock is restored once across all candidate orders.
6. Candidate orders are marked `stock_deducted = false`.

Existing rejected orders with `stock_deducted = false` are assumed already restored and are not backfilled again.

## Runtime reject behavior

`reject_order(target_order_id uuid)`:

1. Requires authentication and the Admin role.
2. Locks the target order with `FOR UPDATE`.
3. Validates that it exists and is pending.
4. Requires `stock_deducted = true`.
5. Aggregates persisted `order_items.quantity` by `order_items.product_id`.
6. Locks each affected product row deterministically.
7. Restores stock under integer range checks.
8. Updates the entire order to rejected and sets `stock_deducted = false`.

The stock restoration and order update occur in the same transaction.

## Concurrency protection

The order is locked first, preventing repeated or concurrent rejection attempts from starting as pending.

The second attempt must wait, re-read the order, and find it is rejected or otherwise not pending. It then raises an invalid-transition error.

Affected product rows are locked in product-ID order, preventing concurrent stock additions from losing updates and avoiding lock-order inconsistency.

No repeated rejection can execute the restoration twice.

## Availability and stock invariants

The migration never updates `provider_products.is_available`.

It never updates stock for approve or complete.

Rejected orders have `stock_deducted = false`.

Pending, approved, and completed orders retain `stock_deducted = true`.

## Security

The replacement `reject_order` remains:

- `SECURITY DEFINER`.
- Using `set_search_path = ''`.
- Explicitly schema-qualified.
- Authenticated and Admin-authorized.
- Revoked from `PUBLIC`, `anon`, and `authenticated` before authenticated-only grant.

## Assumptions

- Migration 1 and Migration 2 have been applied.
- Existing rejected test orders with `stock_deducted = true` still require restoration.
- Persisted `order_items` contain valid product IDs and quantities.
- `provider_products.stock_quantity` is within the supported integer range after restoration.

## Review concern

Backfill restoration assumes that existing rejected test orders with `stock_deducted = true` were deducted and not already restored. The proposed migration implements that assumption through the temporary test-data cleanup rule; an order with `stock_deducted = false` is treated as already restored.
