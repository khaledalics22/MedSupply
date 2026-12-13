# Pharmacist Order Mapping and History Report

## Objective and scope

Completed Step 3 only: corrected shared order mapping and Pharmacist/Admin order hydration to use the deployed `orders` and `order_items` schemas. No SQL migration, RPC, RLS policy, or database object was changed.

## Files changed

- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/state/app_state.tsx`

## Deployed field mapping

### Order fields

- `id` -> `Order.id`
- `request_key` -> `Order.requestKey`
- `subtotal` -> `Order.subtotalAmount`
- `total` -> `Order.totalPrice`
- `status` -> `Order.status`
- `notes` -> `Order.notes`
- `created_at` -> `Order.createdAt`
- `updated_at` -> `Order.updatedAt`
- `confirmed_at` -> `Order.confirmedAt`
- `rejected_at` -> `Order.rejectedAt`
- `completed_at` -> `Order.completedAt`
- `cancelled_at` -> `Order.cancelledAt`
- `stock_deducted_at` -> `Order.stockDeductedAt` and `Order.stockDeducted`
- `stock_restored_at` -> `Order.stockRestoredAt`
- `rejection_reason` -> `Order.rejectionReason`

Legacy response fields are no longer read:

- `total_amount`
- `subtotal_amount`
- `discount_amount`
- `total_quantity`
- `line_count`
- `stock_deducted`

### Derived fields

- `totalItems` is derived by summing `order_items.quantity`.
- `lineCount` is derived by counting mapped order item rows.
- `totalDiscount` is derived safely from item consumer-price snapshots minus the stored `subtotal`, because no stored order-level discount amount is available.
- Discount derivation is used only after item hydration and only for historical display.

### Historical item fields

- `product_id` -> `productId`
- `product_name_snapshot` -> `productName`
- `strength_snapshot` -> `variant`
- `dosage_snapshot` -> `dosage`
- `package_size_snapshot` -> `packageSize`
- `consumer_price_snapshot` -> `consumerPrice`
- `discount_percentage_snapshot` -> `discountPercentage`
- `pharmacist_price_snapshot` -> unit price and pharmacist price
- `quantity` -> quantity
- `line_total` -> line total

The order-items table has no description snapshot, so product description is not fabricated or retrieved as historical description.

## Provider grouping

- `hydrateOrders()` retrieves `order_items` for all requested order IDs in one database query.
- Provider rows are retrieved once and used only to resolve provider name/type metadata.
- Provider/item snapshots remain the primary historical source:
  - `provider_name_snapshot` is used for provider name.
  - Provider type is resolved from the unified `providers` row or falls back to the existing store-safe presentation only when current provider metadata is unavailable.
- Items are grouped by `provider_id` with provider item arrays, preserving multi-provider orders as one order.
- Provider, product, and line keys prevent item duplication in the mapped result.
- Orders with no items map as an order with an empty item list, zero derived quantity/count, and stored subtotal/total values.

## Pharmacist and Admin consistency

- Shared `mapOrder()` now maps actual order and item snapshot fields for both Pharmacist and Admin detail lookups.
- Admin order-list mapping already used actual `total`, `subtotal`, and `order_items_*_snapshot` fields, so no separate defect was found there.
- The Admin list derives item quantity and line count from hydrated item rows; the shared detail mapping derives the same totals/counts from complete snapshots.
- Provider name/type grouping uses the snapshot provider name and unified provider type consistently.

## RLS and authorization

- `getOwnOrdersAsync()` continues to query only the current Pharmacist ID and relies on own-order RLS.
- `getAllOrdersAsync()` remains Admin-oriented and relies on existing Admin RLS.
- `hydrateOrders()` queries only item rows for the selected order IDs and relies on existing own/Admin order-item RLS.
- Provider metadata lookup uses existing provider table access; snapshot provider name remains available if provider metadata is restricted.

## Changes outside scope

- No status action behavior was changed.
- No checkout or request-key behavior was changed.
- No composite cart identity behavior was changed.
- No database migration or SQL object was modified.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in modified order model, hydration, or order layout files.
- No live Supabase order query or runtime UI test was performed.

## Remaining limitations

- The order-items schema has no historical product description or provider type snapshot, so description remains unavailable and provider type relies on provider metadata/safe fallback.
- Provider rows may not expose a provider name/type to a restricted session, but historical provider-name snapshots remain preserved.
- Discount amount is derived from consumer and pharmacist item snapshots because no stored order-level discount amount exists.
- Live RLS, deployed row values, and runtime hydration behavior remain unverified.
