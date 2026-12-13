# Pharmacist Order Lifecycle — Step 6: Admin Confirmation and Completion Audit

## Audit type and scope

Read-only source audit with no file or database changes and no live database/session testing.

Source evidence:
- Admin Order Details UI
- App-state confirmation/completion actions
- Database interface and IoC wiring
- Supabase database implementation
- `confirm_order` and `complete_order` migration definitions
- Order immutability/status-transition trigger
- Pharmacist history/detail refresh behavior
- Admin order list reload behavior

Deployed behavior was not verified. Migration and `database_schema.json` evidence are source/snapshot evidence only and must not be treated as proof of the live Supabase schema cache or runtime data.

## Files and RPCs inspected

- `MedSupply/src/app/layouts/admin_order_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_orders_layout/index.tsx`
- `MedSupply/src/app/index.tsx`
- `MedSupply/src/app/layouts/orders_layout/index.tsx`
- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/supabase/migrations/202612090007_orders.sql`
- `MedSupply/supabase/migrations/202612090003_identity.sql`
- `MedSupply/supabase/migrations/202612090008_privilege_verification.sql`
- `database_schema.json`

RPCs:
- `public.confirm_order(p_order_id uuid)`
- `public.complete_order(p_order_id uuid)`
- Authorization helper `public.medsupply_require_admin()`

## End-to-end confirmation flow

1. In Admin Order Details, the Confirm/Approve action is rendered only when `order.status === 'pending'`.
2. The UI opens a confirmation modal and, on submit, calls app-state `approveOrder(order.id)`.
3. App state calls `IoCContainer.approveOrderAsync(orderId)`.
4. The IoC forwards to `SupabaseDatabase.approveOrderAsync(orderId)`.
5. The Supabase implementation calls `confirm_order` with `{ p_order_id: orderId }`.
6. The RPC requires an Admin profile and locks the order row.
7. The RPC rejects rows not currently pending.
8. It validates that all referenced providers still exist and are active/not deleted.
9. It updates the order to `confirmed`, sets `confirmed_at`, and sets `confirmed_by_admin_id` to the Admin UID.
10. The UI closes the modal and increments `refreshVersion`, causing `getOrderByIdAsync()` to reload the selected order.

## End-to-end completion flow

1. In Admin Order Details, Complete is rendered only when `order.status === 'confirmed'`.
2. The UI opens a completion modal and calls app-state `completeOrder(order.id)`.
3. App state calls `IoCContainer.completeOrderAsync(orderId)`.
4. The IoC forwards to `SupabaseDatabase.completeOrderAsync(orderId)`.
5. The Supabase implementation calls `complete_order` with `{ p_order_id: orderId }`.
6. The RPC requires an Admin profile and locks the order row.
7. The RPC rejects rows not currently confirmed.
8. It updates the order to `completed` and sets `completed_at`.
9. The UI closes the modal and increments `refreshVersion`, causing `getOrderByIdAsync()` to reload the selected order.

## Confirmed correct behavior

1. **UI availability guards:** Confirm/Approve is pending-only and Complete is confirmed-only in Admin Order Details.
2. **Database transition guards:** Both RPC definitions re-check status under a row lock, so stale UI cannot perform an invalid transition.
3. **Admin authorization:** Both RPCs use `medsupply_require_admin()` from migration source; non-Admin or unauthenticated callers should be rejected.
4. **Confirmed status:** `confirm_order` sets `confirmed`, `confirmed_at`, and `confirmed_by_admin_id`.
5. **Completed status:** `complete_order` sets `completed` and `completed_at`.
6. **Duplicate submission protection:** UI submission is guarded by `submitting`, and the confirm/complete buttons are disabled while a request is in progress. Even if a second RPC arrives, the database status guard rejects the invalid repeated transition.
7. **Error handling:** RPC and network failures become returned app-state errors rather than success; the UI stays in the modal, displays the error, and does not close or show success.
8. **Selected-order refresh:** Both successful actions increment the detail refresh version and reload the selected order from Supabase.
9. **Pharmacist refresh:** A Pharmacist role can trigger order refresh paths; `refreshOrders()` and app-state action success retrieve `getOwnOrdersAsync(user.id)`.
10. **No item or pricing mutation:** Confirmation and completion update only status and permitted timestamp/Admin transition columns. They do not update `order_items`, item snapshots, or prices.
11. **No stock mutation:** Neither RPC deducts or restores stock. Confirmation/completion contain no stock-table updates in the inspected migration source.
12. **Immutable transition trigger:** Migration source allows only `pending>confirmed` and `confirmed>completed` for these transitions and rejects changes outside those permitted columns.

## Defects and risks

### High priority — Admin order-list refresh is not explicit from app state

In `approveOrder()` and `completeOrder()`, app state:
- performs an optimistic in-memory status update;
- refreshes `getOwnOrdersAsync()` only when the current user is a Pharmacist;
- does not call `getAllOrdersAsync()` or trigger the Admin orders layout refresh when the current user is Admin.

The selected detail does refresh itself, and returning to the Admin Orders layout remounts/reloads the list. However, there is no immediate Admin-list refresh signal from the detail action. If the app later preserves or adds a non-remounting Admin list state, that list can remain stale until another manual refresh.

### Medium priority — Pharmacist refresh failure can be reported as action failure

When the RPC succeeds, app state optimistically updates the order and then calls `getOwnOrdersAsync()` for a Pharmacist. If that subsequent refresh throws, the action catches it and returns `{ success: false }` even though the RPC had already succeeded.

This can produce an error UI after a successful persisted transition and can confuse whether the action occurred.

### Medium priority — Optimistic timestamps are synthetic

App state sets `confirmedAt` or `completedAt` to `new Date().toISOString()` after the RPC call rather than using RPC-returned timestamps or an immediately completed persisted read for Admin.

The selected detail performs a real Supabase reload, but app-state fallback values are approximate until another persisted refresh replaces them.

### Low/medium priority — UI and app-state status validation are absent as explicit prechecks

The UI uses status-based rendering, and the RPC enforces status transitions. App-state `approveOrder()` and `completeOrder()` do not locally verify the order object's current status or ensure an invalid UI stale-state action is rejected before RPC submission.

The RPC remains the final authority, so this is not a bypass, but stale UI or a stale state object produces an RPC error rather than an immediate local invalid-transition rejection.

### Low priority — Submitted state may have a same-render double-submit edge

The functions check `submitting`, and the button is disabled with `submitting`. React state updates are asynchronous, so two extremely rapid press events before the state re-render could enter `submitAction()` twice. The RPC status guard prevents duplicate persisted transitions, but the UI does not provide a second, synchronous lock ref.

## Pharmacist history/details refresh

- Pharmacist detail and history derive selected order data from `orders` in app state.
- `refreshOrders()` calls `getOwnOrdersAsync(user.id)`.
- App-state confirmation/completion refreshes the Pharmacist's own orders after success.
- Pharmacist details and history are therefore source-designed to reflect persisted status after a successful refresh.
- No live verification was performed for timing, RLS, or concurrent refresh behavior.

## Invalid transitions and stock snapshot behavior

Source evidence:
- `confirm_order` rejects anything other than `pending`.
- `complete_order` rejects anything other than `confirmed`.
- The status-transition trigger rejects transitions outside `pending>confirmed` and `confirmed>completed`.
- Confirmation validates provider existence/status but does not mutate provider stock.
- Completion performs no stock or order-item update.
- Order and order-item immutability are enforced by migration source; historical snapshots should remain unchanged for these RPC calls.

This is source-inspection evidence only. No live SQL, deployed trigger, RLS, or session test confirmed the deployed database is identical.

## Live verification status

Not performed:
- Deployed RPC existence/signatures
- Deployed RPC execution with an Admin session
- Invalid-transition RPC errors
- Duplicate concurrent submissions
- Pharmacist session refresh timing
- RLS behavior
- Provider inactive/deleted confirmation behavior
- Live stock/item snapshot preservation
- Live Admin and Pharmacist UI flows

## Recommended fixes, ordered by priority

1. **High:** Add an explicit app-state or navigation refresh signal for the Admin orders list after successful confirmation/completion.
2. **High:** Distinguish persisted RPC success from subsequent Pharmacist refresh failure so a successful action is not reported as failure.
3. **Medium:** Use persisted RPC timestamps or immediately returned/rehydrated order data instead of synthetic client timestamps.
4. **Medium:** Add stale-status prechecks in app state/detail UI while retaining RPC guards as the database authority.
5. **Low:** Add a synchronous in-flight ref for same-tick duplicate press protection, in addition to the React `submitting` state.

No fixes were implemented.
