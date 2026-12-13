# Pharmacist Order Lifecycle — Step 5: Admin Rejection Reason

## Objective and scope

Corrected the Admin order rejection flow so the reason entered in the Admin Order Details confirmation modal is trimmed, validated, passed through app state and the database abstraction, and persisted by the existing `reject_order` RPC.

## Files changed

- `MedSupply/src/app/layouts/admin_order_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/orders_layout/index.tsx`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/state/app_state.tsx`

No RPC, migration, table, column, RLS policy, or other database object was modified.

## Rejection reason data flow

1. The Admin selects Reject for a pending order in Admin Order Details.
2. The confirmation modal captures the reason in a text input.
3. The UI trims the value and rejects an empty result or a value longer than 2000 characters.
4. `rejectOrder(orderId, reason)` forwards the trimmed reason through app state.
5. `IoCContainer.rejectOrderAsync(orderId, reason)` forwards it to the Supabase database provider.
6. `SupabaseDatabase.rejectOrderAsync(orderId, reason)` validates the value again and calls:
   - RPC: `public.reject_order`
   - Parameter: `p_order_id`
   - Parameter: `p_reason`
7. The existing RPC persists the reason with `btrim(p_reason)` and performs stock restoration through the existing `medsupply_release_order` function.
8. The returned RPC row is mapped to `OrderActionResult`, including `rejectionReason` when available.

## Validation rules and RPC contract

- Leading and trailing whitespace is removed before submission and RPC invocation.
- An empty trimmed reason is rejected locally using the existing `rejectionReasonRequired` translation.
- The local length restriction is 2000 characters, matching the existing RPC/database restriction.
- An overlength reason is rejected locally and is not replaced with a default.
- The Supabase implementation also validates empty and overlength values for direct callers.
- The existing RPC remains responsible for authentication/authorization, Admin role checks, pending-order guard, status transition, timestamps, and exactly-once stock restoration.
- The client does not directly update order or stock tables.

## Refresh and duplicate submission behavior

- A successful rejection refreshes Admin order data with `getAllOrdersAsync()` or Pharmacist order data with `getOwnOrdersAsync()` according to role.
- Admin Order Details refreshes the selected order after a successful action.
- The submit action is guarded by the in-progress state and the confirm action is disabled while submitting.
- Modal close/cancel actions are disabled while submitting and the rejection text is cleared when the modal closes.

## Admin and Pharmacist display consistency

- Admin Order Details already displays `order.rejectionReason` and now receives the persisted reason after refreshing the selected order.
- Pharmacist Order Details continues to display `selectedOrder.rejectionReason`.
- Pharmacist Order History now shows the rejection reason on rejected order cards when persisted data contains it.
- The hardcoded `rejectedByAdministrator` reason was removed from the app-state rejection update.

## Validation performed

- `./node_modules/.bin/tsc --noEmit`: passed with no output/errors.
- No live Supabase RPC call or runtime UI test was performed.
- No database migration or deployed schema change was performed.

## Translation keys

- No new translation keys were introduced.
- Existing key used for the reason field and display: `rejectionReason`.
- Existing key used for empty validation: `rejectionReasonRequired`.
- Existing key used for rejection failure: `unableRejectOrder`.

## Remaining limitations

- Live deployed-session authorization and exact RPC persistence were not verified at runtime.
- The Admin order list is loaded independently in the Admin orders layout; app state refreshes its data after rejection, and remount/back navigation reloads the list from Supabase.
- RPC text is surfaced directly for database errors after submission.
