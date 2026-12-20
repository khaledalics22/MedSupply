# Step 3.7.2 — Shared Notification Architecture Foundation

## Status

Prepared for review only. No SQL migration was applied, no remote/Supabase connection was used, and no deployed database object was modified.

## Repository findings

The deployed Step 3.7.1 foundation uses:

- `admin_notification_events`
- `admin_notification_recipients`
- `admin_push_devices`
- `admin_notification_push_outbox`
- `admin_offer_stock_notification_state`
- Admin-specific event enum `admin_notification_event_type`
- Admin notification and push-device RPCs
- Server-side stock and order/transition triggers
- Recipient RLS and account-owned device RLS

The app currently exposes separate Admin notification types and methods, while the existing notification UI/state is still mock presentation data.

## Recommended target architecture

Use the existing deployed notification tables as the shared physical foundation. This is less disruptive than creating a second set of notification tables and then maintaining synchronization.

The proposed migration:

- Adds `audience_role public.user_role` to `admin_notification_events`.
- Adds `event_key text` for role-neutral event identifiers.
- Changes the event column from the Admin enum to text for future role-specific event types while preserving the existing event values and compatibility names.
- Keeps `admin_offer_stock_notification_state`, stock triggers, and order triggers authoritative for their domains.
- Adds generic compatibility views:
  - `notification_events`
  - `notification_recipients`
  - `push_devices`
  - `push_outbox`
- Adds generic RPCs:
  - `medsupply_create_notification(...)`
  - `list_notifications(...)`
  - `mark_notification_read(...)`
  - `register_push_device(...)`
  - `deactivate_push_device(...)`
- Keeps existing `list_admin_notifications`, `mark_admin_notification_read`, `register_admin_push_device`, `deactivate_admin_push_device`, and `medsupply_create_admin_notification` as compatibility wrappers.

The migration source is:

- `MedSupply/supabase/migrations/202612200002_shared_notification_architecture.sql`

## Why this is least disruptive

- It preserves deployed data, deduplication keys, outbox rows, devices, recipients, triggers, and existing Admin RPC callers.
- It avoids table duplication and cross-table synchronization.
- Existing Admin event functions continue to work through a compatibility wrapper.
- Future Pharmacist event generation can call the shared internal function and receive role-specific audience/dedup/payload fields.
- The Admin stock and order behavior remains in place; only Admin list wrappers and RLS are generalized.

## Recipient and authorization strategy

- Recipient membership remains one row in `admin_notification_recipients` per event and recipient.
- `audience_role` identifies the intended account role.
- Generic fan-out selects profiles of the requested audience role or a supplied recipient-ID allowlist.
- `list_notifications` requires an authenticated Admin or Pharmacist and filters by the authenticated recipient ID and matching audience role.
- `mark_notification_read` updates only the caller-owned recipient row.
- Device registration and deactivation require an authenticated supported role and account-owned device ID.
- Event RLS is recipient-scoped, not merely role-scoped, so one Admin or Pharmacist cannot read another user's recipients or event metadata.
- Direct client writes and internal functions remain revoked; privileged event creation stays in database triggers/internal functions.

## Migration compatibility

- Existing event and dedup rows retain their IDs and stable Admin dedup keys.
- Existing Admin event enums remain in place even though the event column is converted to text.
- Existing Admin RPC names remain available.
- Generic views expose shared names but remain backed by the deployed tables.
- Future Pharmacist event types use text `event_key`, with the Admin enum retained only for compatibility.
- Existing stock deduplication and recreation generation remain unchanged.
- Existing order initial pending key remains `order_pending:<order_id>`; transition keys remain `order_pending:<order_id>:transition:<uuid>`.

## Shared TypeScript foundation

Role-neutral types and contracts were added to:

- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`

The shared domain includes:

- `NotificationRole`
- `NotificationEventType`
- `NotificationEntityType`
- `PushPlatform`
- `NotificationRecord`
- `NotificationPage`
- `PushDeviceRegistration`
- `NotificationPresentation`
- Shared database operations: list, mark-read, register device, and deactivate device

Existing `AdminNotification*` and `AdminPushPlatform` names remain compatibility aliases. No notification UI or Realtime subscription was implemented.

## Role-specific presentation and navigation

The notification center should consume one shared `NotificationRecord` collection and one shared mark-read contract.

Presentation and navigation should be supplied by a role-aware resolver outside the domain model:

- Event key and payload determine title/message resolution.
- Audience role selects the role-specific presentation map and navigation layout.
- Entity type and ID determine a role-specific target route.
- Localization keys remain supplied externally rather than embedded in database payloads.
- The existing notification layout can remain the shared visual shell; role-specific cards/routes can be small adapters, not separate notification centers.

## Push and Realtime boundaries

- Shared push devices and outbox remain role-neutral infrastructure.
- Push delivery stays decoupled and server-side.
- Future Realtime should subscribe to recipient-scoped events or the generic notification RPC/view, with RLS enforced.
- No push delivery, OS integration, or Realtime code was added.

## Risks and approval decisions

- The proposed migration changes the deployed event column type from an enum to text. It is additive to the application domain but should be applied only after a database review.
- Future Pharmacist event names must be coordinated because `event_key` becomes the text API contract.
- Existing Admin list RPC return type changes from enum to text in SQL; app consumers receive strings and remain structurally compatible.
- Generic fan-out defaults to all profiles of the audience role unless an explicit recipient-ID allowlist is supplied.
- The generic event RLS policy depends on recipient rows and matching role; it must remain server-side and not be replaced by UI-only filtering.
- The compatibility views require SQL `security_invoker` support and deployed privileges must be validated during migration review.

## Files changed

- Added migration proposal: `MedSupply/supabase/migrations/202612200002_shared_notification_architecture.sql`
- Updated notification contracts:
  - `MedSupply/src/app/models/data_types.ts`
  - `MedSupply/src/app/models/database.ts`
  - `MedSupply/src/app/models/ioc_container.ts`
  - `MedSupply/src/app/models/supabase_database.ts`
- Added this report.

No migration or database object was applied.

## Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- The migration remains source work only and was not executed.
- No remote Supabase connection, Docker, Expo, application build, `database_schema.json` update, or `i18n.ts` edit occurred.

## Step 3.7.2.1 — Shared notification SQL critical corrections

### Event constraints

- Dropped the deployed Admin-only `admin_notification_events_entity_type` and `admin_notification_events_references` constraints.
- Recreated `admin_notification_events_entity_type` to require a nonblank `entity_type` and preserve exact entity-type mapping for existing four Admin event types, while allowing new role-specific event keys.
- Recreated `admin_notification_events_references` to require a non-null `entity_id` and preserve exact Admin references for pharmacist, order, and offer events; generic event keys are not restricted to the old four keys.
- Existing payload validation and foreign-key integrity remain unchanged.

### Event RLS correlation

- `notification_events_select_audience` now uses `r.event_id = admin_notification_events.id` explicitly.
- The policy still requires a matching recipient row, `r.recipient_id = auth.uid()`, and `p.role = audience_role`; it does not provide role-wide access to other users' events.

### RPC privileges

- `medsupply_create_notification(...)` is revoked from `PUBLIC`, `anon`, and `authenticated`.
- Generic list, read, and device RPCs are revoked from `PUBLIC` and `anon`, then granted to `authenticated` only.
- Recreated and compatibility Admin RPCs receive explicit revoke/grant treatment, preserving authenticated access.

### Push outbox view

- `push_outbox` remains `security_invoker = true` and all view access is revoked from `PUBLIC`, `anon`, and `authenticated`.
- The underlying table RLS and privileges are not weakened.

### Validation

- Static SQL review confirmed constraints, RLS correlation, RPC privileges, and push-outbox protection.
- `./node_modules/.bin/tsc --noEmit` passed.
- No remote operation or migration application occurred.
