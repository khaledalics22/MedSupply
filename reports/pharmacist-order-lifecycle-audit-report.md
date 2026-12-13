# Pharmacist Order Lifecycle End-to-End Audit

## Scope and method

Read-only audit of cart UI/state, checkout, Supabase data access, order migrations/RPCs, order history/details UI, Admin actions, RLS, and the deployed schema snapshot. No application code, SQL, migrations, or database objects were modified.

## Executive summary

The order lifecycle has multiple confirmed critical mismatches between the application and the deployed order schema/RPC contract:

1. **Order submission is broken in the current source.** `createOrderAsync()` calls `create_order` with `order_items_input`, but the deployed migration defines `p_request_key`, `p_items`, and optional `p_notes`. It sends no provider IDs and no request key. It also expects a custom result shape, while the RPC returns `public.orders` row data.
2. **Cart identity is product-ID-based, not provider/product-offer-based.** The application can combine the same central product? The database RPC requires `(provider_id, product_id)`. The app submission drops `sellerId` and does not send the selected offer identity.
3. **Live offer/cart reads are inconsistent with the deployed schema.** Cart refresh/detail and several product methods query `provider_products`, which is absent from `database_schema.json` and the migration set.
4. **Order totals and status snapshots can be mapped incorrectly.** `mapOrder()` reads legacy fields such as `total_amount`, `total_quantity`, and `subtotal_amount`; the migration stores `total`, `subtotal`, and derives no `total_quantity`/`line_count` columns.
5. **No Pharmacist cancellation flow is exposed or implemented.** The database has `cancel_order(p_order_id)`, but the app database abstraction, state provider, and Orders UI have no cancel method/action.
6. **Admin rejection uses a hardcoded reason.** `rejectOrderAsync()` sends `Rejected by administrator` rather than the Admin UI's selected rejection reason.

## 1. Add products/offers to cart

### Confirmed implementation

- Product cards call `addToCart(productId, 1)`.
- App state loads the product by `getProductByIdAsync(productId)` and provider via Store or Manufacturer lookup.
- It checks availability, stock, quantity, and active provider before adding.
- Cart items retain provider ID/type/name, snapshot unit price, discount, consumer price, product details, and quantity.

### Confirmed defect

- `getProductById()` queries `provider_products`, a relation absent from `database_schema.json` and migration 5/6 (which define central `products` and `product_offers`).
- Store and Manufacturer cart/detail offer flows need provider/product offer identity. The app's central `CartItem.productId` and later submission payload do not carry the selected `providerId` reliably enough for `create_order`.
- Same catalog product with offers from multiple providers may be deduplicated in cart by `productId` only, allowing an existing cart entry for one provider to hide or overwrite identity for another provider.

## 2. Update quantities and remove cart items

### Confirmed implementation

- Quantity updates refresh the current product and active provider.
- Quantity zero is removed; quantity decreases and increases are applied locally.
- Remove filters the product ID from cart.
- Cart UI disables quantity increase at the locally stored stock quantity and reports a stock-limit message.

### Confirmed defects

- Product/provider refresh depends on the obsolete `provider_products` path.
- Remove/update deduplicate by `productId` rather than `(sellerId, productId)`, so two offers of the same product from different providers cannot remain separate cart entries.
- Local quantity mutations do not reserve stock or serialize against another checkout/cart session.

## 3. Validate cart before checkout

### Confirmed implementation

- Checkout calls `refreshCartPricing()` before confirmation.
- It checks product existence, provider active status, availability, stock, consumer price, pharmacist price, and discount.
- It returns issue objects for inactive providers/products, insufficient stock, and price/discount changes.
- It does not open the confirmation modal until no change issues are returned.

### Confirmed limitations

- Validation and confirmation are separate client-side steps; a concurrent database stock/price change between review and RPC submission is possible.
- The database RPC is the authoritative recheck and will need to remain the final guard.
- Price issues compare local values with `getProductByIdAsync()`, which may not currently resolve deployed central offers due to `provider_products` mismatch.
- Delivery coverage is not explicitly rechecked client-side during cart refresh; the RPC checks provider coverage at submission.

## 4. Validate current offer availability, stock, and pricing

### Confirmed database behavior

- `create_order` locks provider rows shared and offer rows exclusive in deterministic order.
- It checks approved Pharmacist status and valid delivery area.
- It verifies provider existence, active/non-deleted status, coverage, offer existence, availability, and stock.
- It calculates current subtotal from offer `pharmacist_price` and enforces per-provider minimum order values.
- It decrements stock and snapshots current prices/provider/product names in the same transaction.

### Impact of application mismatch

- The database can enforce the rules correctly if called with the correct signature and items, but the application currently calls wrong arguments and omits provider IDs.
- Therefore the authoritative recheck is not reachable through the current `createOrderAsync()` contract.

## 5. Submit a multi-provider order

### Confirmed database behavior

- `create_order` normalizes and merges duplicate `(provider_id, product_id, quantity)` lines.
- It accepts up to 100 input items.
- It creates one `orders` row and multiple `order_items` rows.
- It locks providers and offers deterministically and performs all stock/order/item updates in one transaction.
- Provider minimum order values apply per provider while the order remains one logical order.

### Confirmed critical application defects

- `createOrderAsync()` sends:
  - RPC argument `order_items_input`, instead of `p_request_key` and `p_items`.
  - No `p_request_key`, no `p_notes`, and no `provider_id` fields.
- The app's payload format is `{ product_id, quantity }`, while the RPC parser requires `provider_id`, `product_id`, and `quantity`.
- `createOrderAsync()` expects `order_id`, `total_quantity`, `line_count`, `subtotal_amount`, `discount_amount`, and `total_amount`, but `create_order` returns `public.orders` fields (`id`, `subtotal`, `total`, `request_key`, `status`, timestamps).
- The app does not generate or pass an idempotency request key.

### Priority finding

**The order submission flow is the highest-priority defect.** The UI can collect and display cart items, but the database submission contract is not reached correctly from the current app payload.

## 6. Persist order items and historical snapshots

### Confirmed database behavior

- `order_items` stores product/provider names and strength/dosage/package snapshots.
- It stores consumer price, discount percentage, pharmacist price, quantity, and line total snapshots.
- `order_items_offer_fkey` restricts deletion of a referenced offer.
- Deferred total constraints verify that order subtotal equals item sum and item line totals match snapshots.
- Catalog/provider later changes do not change snapshot columns.

### Confirmed application mapping behavior

- `hydrateOrders()` reads `order_items` snapshots and provider metadata when permitted.
- Provider name/type fallback is based on item snapshot/provider lookup.
- It creates an `order_provider_groups`-shaped presentation in memory.

### Confirmed mapping defects

- `mapOrder()` reads `row.total_amount`, `row.discount_amount`, `row.subtotal_amount`, `row.total_quantity`, and `row.line_count`, while deployed `orders` fields are `total`, `subtotal`, and no total quantity/line count fields.
- The hydrated order mapping currently risks showing zero/wrong total, discount, subtotal, item count, and total quantity.
- `stock_deducted_at` is not mapped as a boolean correctly; `mapOrder()` reads `row.stock_deducted`, absent from migration.
- `cancelledAt` is not mapped, although the status and migration support cancellation.

## 7. Stock update and overselling

### Confirmed database behavior

- Providers and offers are locked before stock validation/update.
- Stock is checked against merged quantities.
- Stock decrement and order/item inserts occur in the same transaction.
- Request-key advisory locking and existing order lookup make retries with the same key and same items idempotent.
- Rejection/cancellation locks offers and restore stock exactly once through `stock_restored_at`.

### Mismatches and unverified points

- The app calls wrong RPC arguments, so these protections cannot be exercised correctly from submission.
- Live concurrent stock behavior was not executed.
- SQL locking and row guards are confirmed from source, but transaction behavior under a deployed session is unverified.
- Cart stock checks are client-side and depend on the legacy `provider_products` data path.

## 8. Pharmacist order history

### Confirmed implementation

- `OrdersLayout` reads app-state `orders`, refreshes if empty, and filters by Pharmacist ID and status.
- `refreshOrders()` calls `getOwnOrdersAsync(user.id)`.
- `getOwnOrdersAsync()` selects own `orders` and hydrates items.

### Confirmed defects

- RLS permits own order and item reads through migration policies.
- `mapOrder()` schema mismatch can produce wrong totals/count metadata.
- Rejection reason and status fields come through row/item hydration and should reflect database status, subject to mapping.
- App-state does an optimistic local order insertion after create, but the submission itself is broken.

## 9. Order details and status

### Confirmed implementation

- Pharmacist details group lines by provider and show provider/item snapshots, current status, timeline, totals, rejection reason, and Reorder action.
- Order selection is local UI state; Android back clears details.
- Historical values shown should originate from snapshots once hydration mapping is corrected.

### Confirmed defects

- The detail timeline treats cancelled as a terminal status but the UI has no cancel action.
- `mapOrder()` does not map `cancelledAt` and can miscompute total fields.
- Reorder uses current product/offer availability and provider status, not historical snapshots, which is appropriate for a new cart operation but may not preserve the original provider ID if current catalog mapping is mismatched.

## 10. Status transitions

### Confirmed database behavior

- Confirm: pending -> confirmed, Admin only, pending-order guard, provider existence/status checks.
- Complete: confirmed -> completed, Admin only.
- Reject: pending -> rejected, Admin only, mandatory reason, stock restored exactly once.
- Cancel: pending -> cancelled, owning Pharmacist only, stock restored exactly once.
- Status metadata constraints and transition guards preserve terminal states and timestamps.

### Confirmed application gaps

- Pharmacist app has no database abstraction method or UI action for `cancel_order`.
- Admin detail calls `rejectOrder()` using a hardcoded `'Rejected by administrator'` reason instead of the selected Admin reason; the UI may show an inaccurate reason.
- Pharmacist sees status refresh through own-order retrieval after Admin actions.
- Admin action UI updates/refreshes order details, but Pharmacist mismatch remains mainly in cancellation availability and order mapping.

## RLS and authorization

- `orders_select_own` allows a Pharmacist to read only their own orders.
- `orders_select_admin` allows Admin reads.
- `order_items_select_own/admin` preserve equivalent item visibility.
- `create_order`, confirmation, completion, rejection, and cancellation are SECURITY DEFINER RPCs with role/status checks.
- Direct writes to orders/order_items are not granted.

## Highest-priority confirmed issues

1. **Fix `createOrderAsync()` and request/item contract.** Generate/preserve a request key, send `p_request_key`, `p_items`, and provider IDs, and map `public.orders` return fields.
2. **Fix offer identity in cart and product methods.** Remove/replace `provider_products` assumptions with deployed `product_offers`/`products`/`providers` access; key cart entries by `(providerId, productId)`.
3. **Fix order mapping.** Map `subtotal`, `total`, line snapshots, and available timestamps/count fields correctly; add cancellation timestamp.
4. **Add Pharmacist cancellation.** Add RPC wrapper, app-state method, and pending-order cancel action.
5. **Fix Admin rejection reason.** Pass the actual reason entered in the UI to `rejectOrderAsync()`.

## Recommended implementation order

1. Order creation contract and idempotency key.
2. Cart identity and deployed offer lookup/refresh.
3. Order mapping and own-history hydration.
4. Pharmacist cancellation action.
5. Admin rejection reason integrity.
6. Live deployed RPC/concurrency verification.

## Unverified behavior

- Live Supabase RPC signature/response deployment was not exercised.
- Concurrent stock changes and duplicate submissions were not live-tested.
- App runtime loading of migrated `orders`/`order_items` was not executed.
- Admin/Pharmacist UI actions were statically traced, not runtime-tested.
- Actual deployed RLS policy results were not queried through an authenticated session.

## Verification limits

No migration deployment or live database session was used. Findings about SQL transaction behavior are confirmed from migration source and constraint/locking text, not live execution. No application code or database objects were modified.
