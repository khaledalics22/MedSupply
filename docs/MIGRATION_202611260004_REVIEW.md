# Migration 202611260004 — Secure Admin Order Actions Review

## Status

Prepared for review only. This migration has not been executed. No database records, configuration, application code, or existing migrations were changed.

## Migration

`MedSupply/supabase/migrations/202611260004_secure_admin_order_actions.sql`

## Purpose

Adds three atomic, server-side Admin order transition RPCs:

- `approve_order(uuid)` — `pending` → `approved`
- `reject_order(uuid)` — `pending` → `rejected`
- `complete_order(uuid)` — `approved` → `completed`

## Inspected architecture

The migration preserves the existing order schema, RLS, authorization helper, and privilege patterns from:

- `202611260001_orders_schema_rls.sql`
- `202611260002_secure_order_creation.sql`
- `202611260003_immediate_stock_deduction.sql`

The existing `public.is_profile_admin()` SECURITY DEFINER helper is reused as the authorization check.

## Security

Each RPC:

- Requires `auth.uid()` to be non-null.
- Requires `public.is_profile_admin()` to return true.
- Uses `SECURITY DEFINER`.
- Uses `set_search_path = ''`.
- Qualifies order tables and enums explicitly.
- Locks the target order with `FOR UPDATE`.
- Rechecks status after acquiring the lock.
- Revokes execution from `PUBLIC`, `anon`, and `authenticated` before granting execution to `authenticated`.

## Transition behavior

### Approve

Updates the entire order from pending to approved:

- Sets `status = approved`.
- Sets `approved_at`.
- Clears rejection fields.
- Leaves `stock_deducted` unchanged.
- Does not read or update product stock.

### Reject

Updates the entire order from pending to rejected:

- Sets `status = rejected`.
- Sets a non-empty default rejection reason.
- Sets `rejected_at`.
- Clears approval/completion timestamps.
- Leaves `stock_deducted` unchanged.
- Does not restore or modify product stock.

The function signature has no rejection-reason argument, so it uses the fixed non-empty reason `Rejected by administrator.`. This satisfies the order-table rejection constraint while keeping the requested signature unchanged.

### Complete

Updates the entire order from approved to completed:

- Sets `status = completed`.
- Sets `completed_at`.
- Clears `rejection_reason`.
- Preserves `approved_at`.
- Leaves `stock_deducted` unchanged.
- Does not modify product stock.

## Concurrency and atomicity

Each RPC performs:

```sql
select o.*
from public.orders o
where o.id = target_order_id
for update;
```

Concurrent calls serialize on the target order. Each RPC rechecks the persisted status after locking, so duplicate or invalid transitions fail rather than overwriting a newer status.

The authorization check and status update execute in the same RPC transaction.

## Unmodified fields

The RPC updates are limited to status and the timestamp/rejection fields required by the existing constraints.

They do not:

- Update `provider_products.stock_quantity`.
- Update `provider_products.is_available`.
- Update `orders.stock_deducted`.
- Update provider groups or order items.

## Review assumptions

- Migration 1 has been applied before this migration.
- `public.is_profile_admin()` exists and is executable by authenticated users.
- The order status enum contains `pending`, `approved`, `rejected`, and `completed`.
- The existing order timestamp/rejection constraints permit the proposed updates.

## Out of scope

This migration does not change application code, UI, TypeScript, dashboard data, RLS policies, product stock, or product availability.
