# Pharmacist Order Creation Contract Report

## Objective and scope

Implemented Step 1 only: corrected the application integration with the existing `public.create_order(p_request_key uuid, p_items jsonb, p_notes text)` RPC. No SQL migration, RPC, database schema, cart identity implementation, or unrelated order functionality was changed.

## Files changed

- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/state/app_state.tsx`

## RPC contract verification

The deployed migration and schema define:

- RPC: `public.create_order(p_request_key uuid, p_items jsonb, p_notes text default null)`
- Returns: a `public.orders` row, not a custom creation-result object.
- Each `p_items` element requires:
  - `provider_id uuid`
  - `product_id uuid`
  - `quantity integer`
- Duplicate `(provider_id, product_id)` lines are merged by the RPC.
- `p_request_key` provides exactly-once/retry idempotency.

## Corrected RPC arguments

`createOrderAsync()` now calls:

```text
create_order(
  p_request_key,
  p_items,
  p_notes
)
```

The payload is derived from cart entries that already contain `sellerId` and `productId`:

```text
{
  provider_id: item.sellerId,
  product_id: item.productId,
  quantity: item.quantity
}
```

`p_notes` is passed as `null` because the existing checkout UI does not collect order notes.

The service rejects missing provider/product identity and invalid quantity rather than constructing or inferring provider IDs.

## Request-key lifecycle

- A UUID request key is generated lazily for the first submission of a checkout snapshot.
- The key and a stable fingerprint of provider/product/quantity pairs are stored in app-state refs.
- Retrying the same cart snapshot reuses the same request key.
- Changing the cart snapshot changes the fingerprint and generates a new request key.
- A successful submission clears both the key and fingerprint, so the next new checkout starts with a fresh key.
- Failed submissions retain the key while the retrying cart snapshot remains unchanged.

The browser/Node fallback generator creates an RFC-style UUID when `crypto.randomUUID()` is unavailable.

## RPC response mapping

The Supabase provider normalizes an object or array RPC response and maps actual `public.orders` fields:

- `id` -> `orderId`
- `request_key` -> `requestKey`
- `subtotal` -> `subtotalAmount`
- `total` -> `totalAmount`
- `subtotal - total` -> `discountAmount` (derived safely; the migration currently sets both to the subtotal)
- `status` -> order status
- `created_at` -> `createdAt`
- `updated_at` -> `updatedAt`
- `notes` -> `notes`

`totalQuantity` and `lineCount` are derived only from the submitted cart items:

- `totalQuantity` is the sum of quantities.
- `lineCount` is the count of unique `(providerId, productId)` lines.

The implementation no longer reads nonexistent `order_id`, `subtotal_amount`, `total_amount`, `discount_amount`, `total_quantity`, or `line_count` response fields.

## App-state behavior

- Existing checkout review and confirmation flow remains unchanged.
- The same cart snapshot is submitted to the RPC with provider identities.
- Successful response status and timestamps are used in the optimistic order object.
- The cart is cleared only after RPC success.
- Failed/retried submissions preserve the existing request key until success or cart change.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in modified order creation files.
- No SQL migration, RPC, database schema, or database object was modified or deployed.
- No app process or live Supabase RPC call was run.

## Remaining limitations

- Cart identity remains product-ID-based in the rest of the app for this step. If the same product is offered by multiple providers, that broader cart identity issue is not changed here, as required by scope.
- Checkout notes are not collected, so `p_notes` is sent as `null`.
- Live RPC response shape/deployment and real idempotent retry behavior were not runtime-tested.
- Order history mapping and cancellation remain separate audit/implementation steps.
