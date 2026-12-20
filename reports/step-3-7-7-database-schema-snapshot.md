# Step 3.7.7 — Database Schema Snapshot Update

## Updated file

- `MedSupply/database_schema.json`

## Applied migration coverage

- `202612200001_admin_notification_foundation.sql`
  - Existing notification tables, enums, recipient state, push devices, outbox, stock state, triggers, Admin RPCs, RLS/policies, and indexes preserved.
- `202612200002_shared_notification_architecture.sql`
  - Added `audience_role` and `event_key` to `admin_notification_events`.
  - Updated `event_type` to text and generalized event constraints.
  - Added event-key index and shared compatibility views.
  - Added role-neutral fan-out and notification/device RPC contracts plus recipient-scoped RLS records.
- `202612210001_count_unread_notifications.sql`
  - Added `count_unread_notifications()` RPC metadata and authenticated-only execution convention.
- `202612210002_pharmacist_offer_realtime_invalidation.sql`
  - Added approved-Pharmacist/area index.
  - Added `medsupply_offer_realtime_invalidation_trigger()` and `product_offers_realtime_invalidation_trigger` metadata.
- `202612210003_push_outbox_delivery_rpcs.sql`
  - Added `claim_generation` and `receipt_deadline_at` outbox columns.
  - Added claim-generation constraint and receipt reconciliation index.
  - Added `claim_push_outbox`, `record_push_ticket`, `defer_push_receipt`, `list_push_receipts`, and `complete_push_outbox` RPC metadata.

## Snapshot consistency

- JSON syntax parses successfully.
- Snapshot contains 245 records.
- Verified all expected notification routines are represented.
- Verified the offer invalidation trigger and indexes are represented.
- Verified `audience_role`, `event_key`, `claim_generation`, and `receipt_deadline_at` columns are represented.

## Restrictions

- No Supabase or remote database connection was used.
- No SQL or migration was applied.
- No application code, migration file, `i18n.ts`, Expo, Docker, or app process was changed.
