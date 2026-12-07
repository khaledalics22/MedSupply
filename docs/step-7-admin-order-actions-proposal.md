# Step 7 — Admin Order Actions Proposal (Revised)

## Status

Proposal only. No application code, database schema, migrations, database records, configuration, or SQL have been changed and no SQL has been executed. Implementation should wait for approval.

## Scope

This proposal covers:

- Immediate stock deduction when a pharmacist submits an order.
- Atomic stock deduction and order snapshot insertion.
- Product availability as an exclusively manual Admin-controlled field.
- Secure RPC-based Admin approval, rejection, and completion.
- Supabase-backed Admin order summaries.
- TypeScript abstraction and UI integration.
- Concurrency, locking, permissions, constraints, and testing.

## Confirmed business decisions

1. Stock is deducted when an order is submitted.
2. The order begins in `pending` status.
3. Approval does not change stock.
4. Rejection does not restore stock.
5. Completion does not change stock.
6. Every order, including rejected orders, has `stock_deducted = true`.
7. Existing temporary test orders may be migrated with `stock_deducted = true`. All current database records are temporary testing data and will be removed before production, so no retroactive stock reconciliation or existing-order stock deduction is required.
8. `is_available` is manually controlled by an Admin and is never changed by order submission or Admin actions.
9. Restocking does not automatically change `is_available`.
10. Order submission validates both manual availability and sufficient stock.
11. The existing manual product enable/disable workflow remains unchanged.
12. The Admin dashboard order counts reflect persisted Supabase orders.

## 1. Existing implementation findings

### 1.1 Existing `create_order` RPC

`supabase/migrations/202611260002_secure_order_creation.sql` currently:

- Validates authentication and active pharmacist status.
- Parses and validates requested product quantities.
- Rejects duplicate product IDs.
- Locks requested product rows with `FOR UPDATE`.
- Validates deleted status, availability, stock, pricing, and provider ownership.
- Locks and validates Store/Manufacturer provider rows.
- Calculates server-side pricing and provider snapshots.
- Inserts `orders`, `order_provider_groups`, and `order_items` atomically.
- Returns an order ID and totals.

It currently validates stock but does not deduct it.

The implementation comment and loop explicitly say stock is not reserved or changed:

```sql
-- Lock product rows in deterministic UUID order, without reserving stock or changing availability.
```

The stock check is only:

```sql
if v_product.stock_quantity < v_quantity then
```

The RPC therefore does not prevent concurrent unfulfilled pending orders from overselling in terms of available inventory. The existing product locks do not have a lasting stock effect.

### 1.2 Existing status constraint

`supabase/migrations/202611260001_orders_schema_rls.sql` currently defines:

```sql
(status in ('pending', 'rejected') and stock_deducted = false)
or
(status in ('approved', 'completed') and stock_deducted = true)
```

This represents old semantics and must be replaced. It conflicts with the confirmed requirement that rejected orders retain `stock_deducted = true`.

### 1.3 Existing product availability constraint

`supabase/migrations/202611240001_initial_medsupply_foundation.sql` contains:

```sql
constraint provider_products_zero_stock_unavailable check (
  stock_quantity <> 0 or is_available = false
)
```

This constraint also conflicts with manual availability semantics:

- Stock may reach zero while the Admin leaves `is_available = true`.
- Restocking to a positive quantity must not require or trigger an availability change.
- Availability is not derived from stock.

This constraint must be removed or replaced as part of the approved SQL implementation. No replacement constraint should derive availability from stock.

### 1.4 Existing direct privilege and RLS patterns

The order migrations:

- Revoke direct write access to order tables from `anon` and `authenticated`.
- Grant authenticated `SELECT` access.
- Define pharmacist-own and Admin-all SELECT policies.
- Grant execution of `create_order` only to authenticated users.

Existing product migrations grant authenticated users direct product INSERT/UPDATE privileges when the caller passes the Admin RLS policy. That behavior supports current manual product availability management and should be preserved unless separately redesigned.

## 2. Stock and availability rules

### 2.1 Stock source of truth

The only stock-side action on order submission is:

```sql
stock_quantity = stock_quantity - requested_quantity
```

Stock should be deducted immediately, before order and provider snapshot insertion succeeds.

### 2.2 Availability remains manual

`create_order` must not execute any update that modifies `is_available`.

Approval, rejection, and completion must also never modify `is_available`.

Admin product-management flows remain responsible for explicitly enabling or disabling products.

Restocking an existing product must not alter `is_available` and must not implicitly enable or disable it.

### 2.3 Independent availability and stock validation

`is_available` and `stock_quantity` are independent fields, but both remain mandatory checkout validation requirements.

The existing `create_order` check that rejects a product when `is_available != true` must remain:

```sql
if v_product.is_available is distinct from true then
```

The submission path must therefore validate:

- `deleted_at is null`.
- `is_available = true`.
- `stock_quantity >= requested quantity`.
- Product pricing and provider ownership are valid.
- Provider is active and not deleted.
- Provider minimum order is met.

If `is_available = false`, submission is rejected even if sufficient stock exists and no stock is changed.

If `is_available = true`, submission must still validate sufficient stock. Neither field may be used to infer or replace the validation of the other field.

## 3. Minimum `create_order` changes

### 3.1 Preserve product locking

Keep the current deterministic product lock:

```sql
for v_product in
  select p.*
  from public.provider_products p
  join pg_temp.requested_order_items r on r.product_id = p.id
  order by p.id
  for update of p
loop
```

The requested product IDs and quantities should remain unique and valid. `ORDER BY p.id` provides deterministic row lock ordering and reduces cross-order deadlock risk.

### 3.2 Add stock deduction

Inside the existing product loop, after stock sufficiency and pricing/ownership validation, execute:

```sql
update public.provider_products
set stock_quantity = stock_quantity - v_quantity
where id = v_product.id;
```

Do not update `is_available`.

A defensive update or recheck can also be used to guarantee stock cannot become negative:

```sql
update public.provider_products
set stock_quantity = stock_quantity - v_quantity
where id = v_product.id
  and stock_quantity >= v_quantity;

get diagnostics v_rows_updated = row_count;
if v_rows_updated <> 1 then
  raise insufficient-stock exception;
end if;
```

The lock makes this extra condition mostly defensive. It is useful if database updates are changed later or the function is reviewed independently.

### 3.3 Stock reaches zero

When stock reaches zero:

- Keep `is_available` unchanged.
- Leave the product row available or unavailable solely according to the existing manual Admin setting.
- Do not automatically set `is_available = false`.

The existing `provider_products` RLS/select queries may filter products with `stock_quantity > 0` or `is_available = true`. That display filtering remains separate from RPC stock validation.

### 3.4 Preserve availability validation without automatic updates

The proposed `create_order` product loop must preserve:

```sql
if v_product.is_available is distinct from true then
```

A false `is_available` value rejects order submission regardless of available stock.

The RPC must not update `is_available` in the stock update.

The stock deduction to zero must not change `is_available`, and restocking must not change `is_available`. Only automatic availability updates and the existing stock-based zero-stock availability constraint are removed. Availability is an independent, manual Admin-controlled field and remains a checkout requirement.

Deleted products remain unavailable and should still be rejected.

### 3.5 Atomic rollback

Stock deduction must occur inside the same PostgreSQL transaction that:

- Creates the order.
- Creates provider groups.
- Creates order items.
- Calculates and validates provider minimums.

If any later validation or insertion raises an exception:

- Stock deductions roll back.
- Order insertion rolls back.
- Provider-group insertion rolls back.
- Order-item insertion rolls back.

No partial stock update can remain committed.

### 3.6 Set the order stock flag

The initial order insert should set:

```sql
stock_deducted = true
```

The status remains `pending`.

Approval, rejection, and completion do not change this flag.

## 4. Concurrent overselling protection

For two pharmacists submitting concurrently for the same product:

1. RPC A locks the product row.
2. RPC A validates that `is_available = true`.
3. RPC A separately validates that `stock_quantity >= requested_quantity`, then deducts stock.
4. RPC A inserts the order and snapshots and prepares to commit.
5. RPC B waits for the product lock.
6. RPC B re-evaluates the manual availability flag and the newly committed stock value.
7. RPC B succeeds only if `is_available = true` and `stock_quantity >= requested_quantity` both pass.
8. RPC B raises an exception and rolls back if either independent validation fails.

The only stock source is the locked `provider_products.stock_quantity` row.

Deterministic product ordering also prevents two concurrent multi-product submissions from acquiring product locks in inconsistent orders.

## 5. Required schema migration changes

A dedicated approved migration may combine the following changes:

### 5.1 Required migration execution order

The `orders_stock_deducted_status_consistent` changes must execute inside the same migration in this exact order:

1. Drop the existing `orders_stock_deducted_status_consistent` constraint:

```sql
alter table public.orders
  drop constraint if exists orders_stock_deducted_status_consistent;
```

2. Normalize all existing orders before the replacement constraint is added:

```sql
UPDATE public.orders
SET stock_deducted = true
WHERE stock_deducted IS DISTINCT FROM TRUE;
```

This is a simple test-cleanup normalization, not stock reconciliation. All current database records are temporary testing data and will be removed before production. The migration does not deduct stock retroactively or calculate inventory from existing orders.

3. Add the replacement constraint only after every existing row has been normalized:

```sql
alter table public.orders
  add constraint orders_stock_deducted_status_consistent
  check (stock_deducted IS TRUE);
```

The replacement constraint MUST NOT be added before the normalization update. Adding `CHECK (stock_deducted IS TRUE)` before normalizing existing rows could reject or roll back the migration if any existing order still has `stock_deducted = false` or `NULL`.

This makes every order status require the deduction flag.

All current database records are temporary testing data and will be removed before production release. It is therefore safe to normalize existing orders with `stock_deducted = true`. Existing test data is expected to be deleted rather than preserved as production history.

### 5.2 Apply the normalized flag to new orders

After the constraint migration has completed, `create_order` must insert all new pending orders with:

```sql
stock_deducted = true
```

### 5.3 Remove availability-by-stock constraint

Drop:

```sql
provider_products_zero_stock_unavailable
```

No check constraint should enforce that `is_available` is false when stock reaches zero.

No check constraint should change availability from restocking.

### 5.4 No new stock reservation table

No additional reservations table is required because stock deduction itself is the reservation mechanism.

Existing `stock_quantity` is decremented immediately and rejected orders are not restored.

## 6. Proposed Admin action RPCs

All RPCs must:

- Use `SECURITY DEFINER`.
- Use `set search_path = ''`.
- Qualify every relation and built-in function.
- Require a non-null `auth.uid()`.
- Verify `public.is_profile_admin()` inside the function.
- Lock `public.orders` with `FOR UPDATE`.
- Recheck status after locking.
- Update only the entire order status/timestamps/rejection fields.
- Never update `provider_products.stock_quantity`.
- Never update `provider_products.is_available`.
- Return an explicit order ID and status.

### 6.1 `approve_order(order_id uuid)`

Expected behavior:

1. Authenticate and verify Admin role.
2. Lock the order row.
3. Reject a missing order.
4. Reject any status other than `pending`.
5. Update the whole order:

```sql
status = 'approved'
approved_at = pg_catalog.now()
rejection_reason = null
rejected_at = null
completed_at = null
```

No stock, stock-deduction flag, or provider-product change is allowed.

### 6.2 `reject_order(order_id uuid, rejection_reason text)`

Expected behavior:

1. Authenticate and verify Admin role.
2. Trim and validate the rejection reason.
3. Lock the order row.
4. Reject a missing order.
5. Reject any status other than `pending`.
6. Update:

```sql
status = 'rejected'
rejection_reason = pg_catalog.btrim(rejection_reason)
rejected_at = pg_catalog.now()
approved_at = null
completed_at = null
```

No stock restoration and no `stock_deducted` modification is allowed.

### 6.3 `complete_order(order_id uuid)`

Expected behavior:

1. Authenticate and verify Admin role.
2. Lock the order row.
3. Reject a missing order.
4. Reject any status other than `approved`.
5. Update:

```sql
status = 'completed'
completed_at = pg_catalog.now()
rejection_reason = null
```

Keep `approved_at` unchanged.

No stock, stock-deduction flag, or provider-product change is allowed.

### 6.4 RPC return shape

Possible return shape:

```json
{
  "order_id": "<uuid>",
  "status": "approved"
}
```

The status value changes for reject or complete responses.

### 6.5 RPC error states

Recommended SQL state classes:

- `42501`: unauthenticated or non-Admin caller.
- `P0002`: missing order or missing profile.
- `P0001`: invalid status transition.
- `22023`: invalid or blank rejection reason.

Examples:

```sql
raise exception 'Authentication is required.' using errcode = '42501';
raise exception 'Only administrators can approve orders.' using errcode = '42501';
raise exception 'Order does not exist.' using errcode = 'P0002';
raise exception 'Only pending orders can be approved.' using errcode = 'P0001';
raise exception 'A rejection reason is required.' using errcode = '22023';
```

## 7. RPC locking and privileges

### 7.1 Concurrency for order actions

Each action RPC should start with:

```sql
select *
from public.orders
where id = order_id
for update;
```

Concurrent attempts serialize:

- Approve first makes later reject/approve fail because status is no longer pending.
- Reject first makes later approve/reject fail because status is no longer pending.
- Complete can only succeed after pending → approved.
- Duplicate completion/rejected-complete attempts fail through status rechecks.

The status test must occur after acquiring the row lock.

### 7.2 RPC privileges

For every new RPC:

```sql
revoke execute on function public.approve_order(uuid) from public, anon, authenticated;
grant execute on function public.approve_order(uuid) to authenticated;
```

Apply the equivalent for reject and complete.

The order tables should continue to revoke direct writes from `anon` and `authenticated`.

The RPCs perform writes under `SECURITY DEFINER` after their internal Admin authorization checks.

A caller must not rely on RLS to perform an action; the function must verify `public.is_profile_admin()` itself.

### 7.3 Product availability privileges

Do not add or use an order-action RPC that changes product availability or stock.

Manual product-management direct updates remain subject to existing Admin RLS and product update privileges.

If stricter stock-column isolation is desired later, it should be implemented as a separate product-management security change rather than bundled into order actions.

## 8. TypeScript Database abstraction changes

### 8.1 Add action result types

In `src/app/models/data_types.ts`, add:

```ts
export interface OrderActionResult {
  orderId: string;
  status: 'approved' | 'rejected' | 'completed';
}
```

Optionally add a server response type for the RPC wrappers.

### 8.2 Extend `Database`

In `src/app/models/database.ts`, add:

```ts
approveOrderAsync(orderId: string): Promise<OrderActionResult>;
rejectOrderAsync(orderId: string, reason: string): Promise<OrderActionResult>;
completeOrderAsync(orderId: string): Promise<OrderActionResult>;
getAllOrdersAsync(): Promise<Order[]>;
getOrderByIdAsync(orderId: string): Promise<Order | undefined>;
```

The read methods already exist and should be reused.

### 8.3 Implement SupabaseProviderDatabase methods

In `src/app/models/supabase_database.ts`, add methods that:

- Call `client.rpc()` for the three action RPCs.
- Check `error` and throw meaningful, non-sensitive errors.
- Validate returned `data` as an object.
- Validate `order_id` as a non-empty UUID-shaped string.
- Validate the status returned by the RPC.
- Return `OrderActionResult`.

No UI component should call `supabase.rpc()` directly.

### 8.4 Route through ProviderAwareDatabase

In `src/app/models/ioc_container.ts`, route the action methods to `supabaseProviderDatabase`:

```ts
approveOrderAsync(orderId: string) {
  return this.supabaseProviders.approveOrder(orderId);
}

rejectOrderAsync(orderId: string, reason: string) {
  return this.supabaseProviders.rejectOrder(orderId, reason);
}

completeOrderAsync(orderId: string) {
  return this.supabaseProviders.completeOrder(orderId);
}
```

Keep MockDatabase implementations isolated for test use.

## 9. AppState changes

### 9.1 Replace local order actions

The existing `app_state.tsx` action implementations are local-only or currently deduct mock stock:

- `approveOrder()` calls `approveAndDeductOrderStock()`.
- `rejectOrder()` updates local state only.
- `completeOrder()` updates local state only.

Production implementations must instead:

1. Call the appropriate async Database method.
2. Await the server result.
3. Update local compatibility state only after RPC success.
4. Return explicit success/error information.
5. Never deduct or restore stock in application code.

Suggested context contracts:

```ts
approveOrder: (
  orderId: string
) => Promise<{ success: boolean; errors: string[] }>;

rejectOrder: (
  orderId: string,
  reason: string
) => Promise<{ success: boolean; errors: string[] }>;

completeOrder: (
  orderId: string
) => Promise<{ success: boolean; errors: string[] }>;
```

### 9.2 Local state remains compatibility state

The local `orders` array may remain for existing pharmacist and navigation behavior, but it must no longer be authoritative for Admin summaries or status transitions.

After a successful RPC:

- Re-fetch or replace the order from Supabase if practical.
- Otherwise update only the matching local record's status/timestamps.
- Do not infer stock changes.

A rejected local order remains marked rejected and keeps the snapshot stock state because stock is never restored.

### 9.3 Checkout validation

The existing `createOrderAsync()` mapping should validate:

- A non-empty UUID-shaped `order_id`.
- `status === 'pending'`.
- Finite and non-negative totals.
- `total_quantity > 0`.
- `line_count > 0`.

`AppState.createOrder()` should add a local compatibility order only after this validated RPC result. The cart should clear only after successful server confirmation.

## 10. Admin dashboard integration

The Admin dashboard currently reads local `AppState.orders` for pending, approved, rejected, and completed summaries. It must be changed to server-backed order data.

The smallest practical implementation sequence:

1. Add an async dashboard order-summary fetch using `getAllOrdersAsync()`.
2. Reuse the existing database abstraction method.
3. Store dashboard loading, orders, and error state locally inside `AdminLayout` or a purpose-built hook.
4. Fetch on mount and when an order action succeeds.
5. Compute status counts from returned persisted orders.
6. Add the existing/reusable Retry behavior.
7. Continue using `getAllOrdersAsync()` in the Admin Orders list.

For this step, `getAllOrdersAsync()` remains the dashboard data source. A dedicated order-summary RPC should not be introduced unless order volume grows significantly in the future. It is mentioned only as a possible scalability optimization and is outside the scope of Step 7.

### 10.1 Required states

The dashboard should render:

- Loading placeholder or loading text while fetching.
- Error panel and Retry control on fetch failure.
- Empty/pending preview behavior when no persisted orders exist.
- Counts derived from persisted order status.

It must not merge or fall back to `AppState.orders` for persisted dashboard counts.

### 10.2 Pending preview

The pending preview should be derived from the same fetched persisted order array, ordered by `createdAt` descending, and show at most three entries.

## 11. Admin Orders list integration

`AdminOrdersLayout` already uses `getAllOrdersAsync()` and local React state only for filtering, search, and display.

It should:

- Add a refresh callback after a server action.
- Preserve loading/error/retry behavior.
- Continue to filter persisted statuses.
- Not merge `AppState.orders` into the list.
- Refresh after approve/reject/complete success.

## 12. Admin detail integration

`AdminOrderDetailLayout` already uses `getOrderByIdAsync()` for read-only persisted order details.

Restore action controls with server-backed RPC calls:

- Pending: Approve and Reject.
- Approved: Complete.
- Rejected/completed: no action controls.

UI behavior:

- Add confirmation dialogs.
- Disable controls during submission.
- Prevent duplicate submissions locally while the RPC is pending.
- Display Supabase/RPC errors.
- Re-fetch `getOrderByIdAsync(orderId)` after success.
- Refresh list/dashboard data after success.
- Never calculate or deduct stock in the UI.

## 13. No direct UI Supabase calls

The UI must continue to use:

```text
UI component
  -> AppState or Database abstraction
  -> ProviderAwareDatabase
  -> SupabaseProviderDatabase
  -> Supabase RPC
```

No Admin layout or UI component should import or call the raw Supabase client for these operations.

## 14. MockDatabase boundary

`MockDatabase` can continue to support isolated tests.

Production routing must continue to use `supabaseProviderDatabase` for:

- Order creation.
- Order reads.
- Admin order actions.

Mock action methods should be clearly test-only and must not be used as fallback for real Supabase operations.

If synchronous local stock methods remain in `MockDatabase`, remove or bypass their use from production `approveOrder`, `rejectOrder` and `completeOrder` implementations.

## 15. Testing strategy

### 15.1 Order submission tests

Verify:

1. A successful order deducts each requested product by the requested quantity once.
2. A multi-provider order deducts every requested product atomically.
3. Minimum-order failure rolls back order and all stock deductions.
4. Missing provider or inactive/deleted provider failure rolls back stock.
5. Invalid pricing or stock failure rolls back the complete transaction.
6. Insufficient stock creates no order, provider group, or order item and no stock change.
7. `is_available = false` with sufficient stock rejects order submission without changing stock.
8. `is_available = true` with sufficient stock allows submission.
9. `is_available = true` with insufficient stock rejects submission.
10. Stock reaching zero leaves `is_available` unchanged.
11. Restocking leaves `is_available` unchanged.

### 15.2 Concurrent submission tests

Use two simultaneous submissions for the last available stock.

Verify:

- One order succeeds and commits stock deduction.
- The other receives an insufficient-stock exception.
- The loser creates no order or provider/item rows.
- No stock becomes negative.

Repeat with the same product in a multi-product order to confirm deterministic lock ordering and all-or-nothing rollback.

### 15.3 Admin action tests

Verify:

1. Pending → approved succeeds for Admin.
2. Pending → rejected succeeds for Admin with a non-blank reason.
3. Approved → completed succeeds for Admin.
4. Pending → completed fails.
5. Rejected → approved/rejected/completed fails.
6. Completed → approve/reject/complete fails.
7. Duplicate Admin actions do not change stock or status twice.
8. Approval, rejection, and completion never update stock or availability.
9. Rejection leaves stock deducted.
10. Rejection from a pending order does not restore inventory.

### 15.4 Authorization tests

Verify:

- Anonymous callers cannot execute the RPCs.
- Authenticated pharmacist callers cannot execute Admin actions.
- Authenticated Admin callers can execute valid transitions.
- Direct authenticated writes to order tables remain blocked.
- Direct anonymous writes remain blocked.

### 15.5 Dashboard/list/detail tests

Verify:

- Dashboard counts are read from Supabase data, not local `AppState.orders`.
- Loading state appears during initial fetch.
- RPC or network error appears with retry.
- Retry fetches persisted orders again.
- After an action, list/detail/dashboard refresh reflects the server state.
- No stale local status remains authoritative after refresh.
- A browser/app reload restores dashboard and list counts from Supabase.

## 16. Implementation sequence for approval

1. Add a dedicated SQL migration for:
   - `stock_deducted = true` constraint replacement.
   - Existing order flag normalization.
   - Removal of the stock-to-availability constraint.
   - `create_order` stock deduction update.
   - Preservation of `is_available = true` validation in `create_order`.
2. Add dedicated approval, rejection, and completion RPC migrations.
3. Validate privilege grants and direct order-table write restrictions.
4. Add action result types to `data_types.ts`.
5. Add action methods to `Database` and `MockDatabase` test implementations.
6. Implement action RPC wrappers in `SupabaseProviderDatabase`.
7. Route action methods through `ProviderAwareDatabase`.
8. Replace AppState local stock/status actions with async RPC-backed actions.
9. Restore Admin detail controls and action confirmations.
10. Add Supabase-backed Admin dashboard fetching, loading, error, and retry states.
11. Refresh list/detail/dashboard after successful actions.
12. Add and run concurrency, transaction, authorization, and UI tests.

## 17. Final implementation constraints

The implementation will preserve:

- Existing `Database`/`ProviderAwareDatabase`/`SupabaseProviderDatabase` architecture.
- Existing order snapshot tables and historical item snapshots.
- Existing RLS patterns for order reads.
- Existing manual product availability and restocking workflows.
- Existing admin and pharmacist UI/navigation architecture.
- MockDatabase isolation for tests.

The implementation will not:

- Change `is_available` during order submission or stock updates.
- Restore stock on rejection.
- Deduct additional stock on approval or completion.
- Expose direct order-table writes to clients.
- Merge local compatibility orders into Admin persisted dashboards or lists.
- Execute SQL or modify database state before explicit approval.
