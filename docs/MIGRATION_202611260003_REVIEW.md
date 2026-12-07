# Migration 202611260003 — Immediate Stock Deduction Review

## Status

Prepared for review only. This migration has not been executed, and no database records or configuration have been changed.

## Migration

- `MedSupply/supabase/migrations/202611260003_immediate_stock_deduction.sql`

## Purpose

This migration implements the first Step 7 behavior: deducting `provider_products.stock_quantity` immediately when a pharmacist successfully submits an order.

It does not implement:

- Admin approval RPCs.
- Admin rejection RPCs.
- Admin completion RPCs.
- Dashboard changes.
- UI or TypeScript changes.
- Stock restoration for rejected orders.
- Retroactive reconciliation of existing orders.

## Existing definitions inspected

The migration was prepared from:

- `MedSupply/supabase/migrations/202611240001_initial_medsupply_foundation.sql`
- `MedSupply/supabase/migrations/202611260001_orders_schema_rls.sql`
- `MedSupply/supabase/migrations/202611260002_secure_order_creation.sql`

## Schema changes

### Order stock-deduction constraint

The migration executes these operations in one transaction and in this exact order:

1. Drop `orders_stock_deducted_status_consistent`.
2. Normalize existing temporary test orders:

```sql
UPDATE public.orders
SET stock_deducted = true
WHERE stock_deducted IS DISTINCT FROM TRUE;
```

3. Add the replacement constraint:

```sql
alter table public.orders
  add constraint orders_stock_deducted_status_consistent
  check (stock_deducted IS TRUE);
```

The constraint is not created before normalization. This avoids migration failure on existing rows containing `false` or `NULL`.

This normalization does not reconcile inventory and does not deduct stock retroactively. All current database records are temporary testing data and are expected to be removed before production.

### Product availability constraint

The migration removes:

```text
provider_products_zero_stock_unavailable
```

It does not add another stock-derived availability constraint.

`is_available` remains manually controlled by the Admin. Reaching zero stock will not disable a product, and restocking will not enable or disable a product.

## Updated `create_order` behavior

The existing function signature and JSON/JSONB return contract are preserved:

```text
public.create_order(order_items_input jsonb) -> jsonb
```

The migration replaces the existing function definition while retaining:

- Authentication using `auth.uid()`.
- Active pharmacist profile validation.
- JSON array and item validation.
- Maximum 50-item validation.
- Duplicate product ID rejection.
- Deterministic `FOR UPDATE` product locking.
- Deleted-product validation.
- Manual `is_available = true` validation.
- Independent `stock_quantity >= requested quantity` validation.
- Product pricing and provider ownership validation.
- Store/Manufacturer locking and active/deleted validation.
- Minimum provider subtotal validation.
- Order, provider-group, and item snapshot creation.
- Original JSON return structure.
- `SECURITY DEFINER`, `set_search_path = ''`, schema qualification, and execute grants.

### Immediate stock deduction

For every locked requested product, the RPC:

1. Rechecks availability.
2. Rechecks deleted status.
3. Rechecks sufficient stock.
4. Validates pricing and provider ownership.
5. Executes:

```sql
update public.provider_products
set stock_quantity = stock_quantity - v_quantity
where id = v_product.id
  and stock_quantity >= v_quantity;
```

6. Uses `GET DIAGNOSTICS v_rows_updated = ROW_COUNT`.
7. Raises an insufficient-stock exception unless exactly one row was updated.

The update never assigns `is_available`.

## Concurrency guarantee

The RPC locks each requested product row in deterministic UUID order using:

```sql
for v_product in
  select p.*
  from public.provider_products p
  join pg_temp.requested_order_items r on r.product_id = p.id
  order by p.id
  for update of p
loop
```

Concurrent submissions are serialized per product row. A second transaction waits and re-evaluates the current availability and stock after the first transaction commits or rolls back.

Both independent conditions must pass:

- `is_available = true`
- `stock_quantity >= requested_quantity`

The conditional update and row-count check provide a defensive second check against concurrent or unexpected stock changes.

## Transaction safety

The migration uses one transaction for constraint and availability changes.

The RPC keeps stock deductions and order records in the same transaction:

- Product stock updates.
- `orders` insert.
- `order_provider_groups` inserts.
- `order_items` insert.

If any validation or insert fails, PostgreSQL rolls back all stock deductions and order records created by that transaction.

For a multi-product order, a failure for any product rolls back every product deduction and every order insert.

## New order stock flag

Every successful RPC order insert sets:

```sql
stock_deducted = true
```

The status remains `pending`.

Approval and completion RPCs are not included in this migration, and this migration does not introduce stock restoration or additional deduction behavior.

## Security and privilege review

The function remains:

- `SECURITY DEFINER`.
- Configured with `set_search_path = ''`.
- Granted to `authenticated` only.
- Revoked from `public`, `anon`, and `authenticated` before the authenticated grant.

This preserves the existing least-privilege RPC pattern. Clients still do not receive direct order-table write privileges.

Existing order RLS policies and provider-table policies are unchanged.

## Important implementation assumptions

- The existing order and provider migrations must already be deployed.
- All current order rows are temporary test data.
- Existing test orders do not require retroactive stock reconciliation.
- `is_available` is manually controlled and is not an inventory-derived field.
- Provider minimums and provider status remain enforced.
- The stock update is designed to be fully rolled back with the RPC transaction.

## Review concerns

1. Execute this migration only after the earlier order and foundation migrations are applied.
2. Review that all existing order rows can accept `stock_deducted = true` before normalization.
3. Review that `provider_products_zero_stock_unavailable` is the exact constraint name.
4. Confirm the deployed database product has no additional constraints or triggers that derive `is_available` from stock.
5. Add concurrent submission tests before production use.
6. This migration does not implement the later Admin actions, which must preserve `stock_deducted = true` and perform no stock changes.
