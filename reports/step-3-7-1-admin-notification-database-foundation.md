# Step 3.7.1 — Admin Notification Database Foundation

## Status

Prepared for review only. The migration was **not applied**, no remote/Supabase service was contacted, and `database_schema.json` was not changed.

## Proposed schema

### Persistent notification events

- `admin_notification_events`
  - `event_type` enum: `pharmacist_pending`, `order_pending`, `offer_low_stock`, `offer_out_of_stock`
  - Generic `entity_type` and `entity_id`
  - Relevant FK fields: `pharmacist_id`, `order_id`, `provider_id`, `product_id`
  - `payload` JSON object
  - `dedup_key` with a unique constraint
  - `created_at`

For offer events, `entity_id` is the provider ID while `provider_id` and `product_id` preserve both relevant offer references.

### Recipient and read state

- `admin_notification_recipients`
  - One row per event per Admin recipient
  - `recipient_id`
  - `read_at`
  - Unique `(event_id, recipient_id)`

### Push token registration

- `admin_push_devices`
  - Authenticated account association (`account_id`)
  - Push token, platform, device name, active state
  - Created/updated/last-seen timestamps
  - Push token uniqueness prevents one token from being registered as duplicate device rows

### Push delivery outbox

- `admin_notification_push_outbox`
  - References event, recipient, and device
  - Status enum: `pending`, `sending`, `delivered`, `failed`
  - Attempt count, next attempt, claimed time, last attempt, delivered time
  - Failure text and provider message ID
  - Unique `(event_id, recipient_id, device_id)`

### Stock transition state

- `admin_offer_stock_notification_state`
  - Tracks the current stock bucket and dedup generation per offer
  - Buckets: `unlimited`, `normal`, `low`, `out`

## Event generation and transition rules

- **Pharmacist pending:** AFTER INSERT on `profiles`, generated only for a Pharmacist whose initial `account_status` is `pending`.
- **Order pending:** AFTER INSERT on `orders`, generated only when the initial status is `pending`. Idempotent order retries do not insert a second order and therefore do not duplicate an event.
- **Offer low stock:** Entering stock `1–5` emits `offer_low_stock`.
- **Offer out of stock:** Entering stock `0` emits `offer_out_of_stock`.
- **NULL stock:** emits no stock notification; NULL remains unlimited.
- `is_available` is not used to decide stock event type.
- Stock notifications occur only on bucket transitions. Updates from `5` to `3`, or `normal` to another normal value, do not emit events.
- Replenishing to NULL or above `5` advances the offer notification state. Returning to low/out stock can produce a new event.

## Reliability and deduplication

- Event creation and recipient/outbox fan-out occur in the same database transaction as the source insert/update.
- Notifications remain in-app rows even if every push outbox delivery fails.
- `dedup_key` is unique for final database-level duplicate protection.
- Pharmacist key: `pharmacist_pending:<profile_id>`.
- Order key: `order_pending:<order_id>`.
- Offer key: event type, provider ID, product ID, source stock bucket, and stock-transition generation.
- Stock-state generation advances across replenishment/bucket changes so a low or out state can occur again after replenishment without changing every update.

## RLS and authorization

- Direct table privileges are revoked from `anon` and client writes.
- Admin event metadata is readable only by authorized Admin profiles.
- Recipient rows are readable only by the matching authenticated Admin account.
- Read-state updates are not directly grantable; `mark_admin_notification_read` validates the Admin and recipient before updating.
- Push-device reads are self-scoped to the authenticated Admin account.
- Registration/deactivation use authenticated RPCs that validate the Admin role and authenticated account.
- Internal event and outbox fan-out functions are revoked from `public`, `anon`, and `authenticated`.
- Service-role credentials are not included in the app or migration.

Client-facing RPC contracts prepared:

- `register_admin_push_device`
- `deactivate_admin_push_device`
- `list_admin_notifications`
- `mark_admin_notification_read`

## Push architecture

Push delivery is decoupled through `admin_notification_push_outbox`. A later server-side worker or Edge Function must claim pending rows, call an OS push provider, update status/retry fields, and disable stale tokens as required.

The proposed outbox supports:

- Retry scheduling (`next_attempt_at`)
- Concurrent claim protection (`claimed_at`)
- Attempt accounting
- Delivered/failed terminal states
- Failure diagnostics
- Provider message IDs

No mobile client push sending is implemented or intended.

## Application integration preparation

Prepared types and database contracts in:

- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`

The existing abstraction now includes notification-page listing, read marking, push-device registration, and push-device deactivation. No UI or Realtime subscription was added.

## Files changed / prepared

- Added migration: `MedSupply/supabase/migrations/202612200001_admin_notification_foundation.sql`
- Updated notification contracts in the app model files listed above
- This report

## Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- Migration was not executed or syntax-verified against a live database.
- No Expo, Docker, build, test-suite, or remote service operation was performed.

## Assumptions and unresolved dependencies

- The deployed/database migration order is assumed to include the existing `profiles`, `providers`, `products`, `product_offers`, and `orders` objects and role helper `medsupply_require_admin`.
- The migration is prepared as a source migration and does not update the deployment snapshot.
- Server-side push provider credentials and delivery worker identity are intentionally unresolved and must be added in a later implementation step.
- Push platform/device behavior depends on the eventual Expo or OS push integration.
- Recipient fan-out is based on Admin profiles existing at event creation time.
- Offer entity identity uses the provider ID because a composite provider/product offer has no existing single UUID. Both IDs remain explicit foreign references.
- The outbox does not yet include a worker claim-specific RPC or row lock; these should be implemented with the later server-side delivery integration.

## Step 3.7.1.1 — SQL defect corrections

### Exact changes

- Removed `STRICT` from `public.medsupply_stock_notification_bucket(p_stock integer)`.
  - `NULL` now maps to `unlimited` through the existing CASE expression.
  - `0` maps to `out`, `1–5` maps to `low`, and values greater than `5` map to `normal`.
  - The stock trigger can now insert or update an offer with `NULL` stock and update `admin_offer_stock_notification_state` with the `unlimited` bucket.
- Changed `public.deactivate_admin_push_device(p_device_id uuid)` from `STABLE` to `VOLATILE`.
  - Existing Admin authorization and authenticated account ownership checks are unchanged.
  - Only the caller's matching device row can be deactivated.
- Updated `public.medsupply_order_notification_trigger()` and `orders_admin_notification_trigger`:
  - AFTER INSERT pending orders generate `order_pending`.
  - AFTER UPDATE of `status`, transitions whose new status is `pending` generate `order_pending`.
  - Ordinary updates while the order remains pending do not generate another event.
  - The existing `order_pending:<order_id>` deduplication key and payload remain unchanged.

### Static verification

- Confirmed the stock function has no `STRICT` attribute.
- Confirmed its CASE maps `NULL` to `unlimited`.
- Confirmed `deactivate_admin_push_device` is declared `VOLATILE`.
- Confirmed the order trigger is `AFTER INSERT OR UPDATE OF status` and its function requires a pending INSERT or a transition from a status other than pending.

### Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- The migration was not executed or applied.
- No remote service, Supabase connection, database object, Docker process, Expo process, build, or test suite was used.
- `database_schema.json` and `i18n.ts` were not modified.

## Step 3.7.1.2 — Preflight dependency correction

### Exact preflight changes

- Added a clear preflight exception if `public.providers` is missing.
- Added a clear preflight exception if `public.products` is missing.
- Added a preflight check for `public.is_admin()` using `to_regprocedure('public.is_admin()')` and verification that `pg_get_function_result(...)` is `boolean`.
- The existing checks for `public.user_role`, `public.profiles`, `public.orders`, and `public.product_offers` remain in the preflight block.
- No notification objects, schema, triggers, RPCs, RLS policies, or application code were changed.

### Previous SQL fixes verified intact

- `medsupply_stock_notification_bucket(p_stock integer)` remains non-`STRICT`, with `NULL` mapped to `unlimited`.
- `deactivate_admin_push_device(p_device_id uuid)` remains `VOLATILE`.
- The order notification trigger remains `AFTER INSERT OR UPDATE OF status`; it generates for pending INSERTs and transitions into pending, but not for ordinary updates that remain pending.

### Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- The migration remains unapplied and was not sent to Supabase or any remote service.
- `database_schema.json` and `i18n.ts` were not modified.

## Step 3.7.1.3 — Final critical SQL corrections

### Stock generation across deletion/recreation

- The `INSERT` branch of `medsupply_offer_stock_notification_trigger()` now uses one atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` statement for `admin_offer_stock_notification_state`.
- If no stock-state row exists, the inserted row starts at generation `1`.
- If a stock-state row exists, the conflict update increments `s.generation` by `1`; the returned value is stored in `v_generation`.
- Recreation is still modeled as entering from `unlimited`, and the recreated offer's resulting generation is used in the low/out event deduplication key.
- `admin_offer_stock_notification_state` has no delete trigger and remains preserved when an offer is deleted, because the state table is separate from `product_offers`.
- The atomic primary-key conflict update prevents generation loss through concurrent inserts or recreations.

Deletion/recreation behavior: deleting an offer leaves its stock-state row intact. Recreation enters stock from `unlimited`; the atomic conflict update advances generation and recreating with stock `1–5` or `0` can emit a fresh low-stock or out-of-stock event. Normal state updates remain subject to the existing bucket-transition rules.

### Authorization-helper preflight

- Added an exact `to_regprocedure('public.medsupply_require_admin()')` lookup.
- Added `pg_get_function_result(...)` validation that the exact function returns `uuid`.
- Missing or incorrectly signed helper causes a clear preflight exception before notification objects are created.
- Existing `public.is_admin()` Boolean, `public.user_role`, `public.profiles`, `public.providers`, `public.products`, `public.orders`, and `public.product_offers` checks remain intact.

### Previously corrected behavior verified

- `medsupply_stock_notification_bucket(integer)` remains non-`STRICT`; `NULL` is `unlimited`, `0` is `out`, `1–5` is `low`, and greater-than-`5` is `normal`.
- `deactivate_admin_push_device(uuid)` remains `VOLATILE` and retains the Admin authorization and account-ownership checks.
- `orders_admin_notification_trigger` remains `AFTER INSERT OR UPDATE OF status`; pending INSERT and transition-to-pending cases generate events, ordinary pending updates do not, and `order_pending:<order_id>` remains the deduplication key.

### Local validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- SQL execution and live database behavior were not validated.
- No remote Supabase connection or migration application occurred.
- No database object, `database_schema.json`, `i18n.ts`, UI, or application code was changed for this step.

## Step 3.7.1.4 — Order pending transition deduplication

### Exact key change

- Initial pending INSERT keeps the stable key `order_pending:<order_id>`.
- UPDATE transitions from a non-pending status into pending now use `order_pending:<order_id>:transition:<random_uuid>`.
- The UUID is generated inside `medsupply_order_notification_trigger()` for each actual transition, so separate confirmed/rejected transitions back into pending receive distinct keys.
- The trigger condition remains `new.status = 'pending' AND (tg_op = 'INSERT' OR old.status IS DISTINCT FROM 'pending')` on `AFTER INSERT OR UPDATE OF status`.

### Static six-scenario verification

1. Initial pending INSERT: matches INSERT; uses stable `order_pending:<order_id>`; event is generated.
2. Pending → confirmed: new status is not pending; no event.
3. Confirmed → pending: update with old status distinct from pending; uses a transition UUID; event is generated.
4. Pending → rejected: new status is not pending; no event.
5. Rejected → pending: update with old status distinct from pending; uses another transition UUID; event is generated.
6. Pending → pending ordinary update: trigger only runs for status updates, and old status is not distinct from pending; no event.

The event payload, type, recipient fan-out, and in-transaction creation behavior are unchanged.

### Preserved behavior

- Stock recreation uses atomic generation increment and remains unchanged.
- `medsupply_require_admin()` and `is_admin()` preflight checks remain unchanged.
- Nullable stock, volatile device deactivation, and stock-transition behavior remain unchanged.

### Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- No remote Supabase connection or migration application occurred.
- No live SQL or database execution was performed.
