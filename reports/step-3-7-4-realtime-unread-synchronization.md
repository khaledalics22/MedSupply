# Step 3.7.4 — Shared Realtime and Accurate Unread Counts

## Implemented

- Added one shared notification Realtime subscription abstraction for both Admin and Pharmacist users.
- The AppStateProvider owns subscription lifecycle, account switching, foreground, and reconnect reconciliation.
- Recipient Realtime events filter `admin_notification_recipients` by the authenticated recipient ID.
- Relevant-table events invalidate or revalidate active layout cache prefixes for profiles, orders, and product offers.
- Duplicate recipient events re-run existing deduplicated database reads; notification state is stable on `notification_id`.
- Mark-as-read updates local read state, writes notification cache state, and refreshes the authoritative unread count.
- Foreground and network reconnect refresh the notification list/count and revalidate only the active layout.

## Realtime and publication limits

- The app now creates one channel per account role and ID.
- Supabase Realtime table publication is not verified in this workspace and no remote database was queried.
- If `supabase_realtime` publication or RLS does not include the subscribed tables, subscriptions may not deliver events. The implementation also reconciles on foreground/reconnect, but working Realtime delivery remains deployment-dependent.
- The implementation does not access `push_outbox` or create private subscriptions for other accounts.

## Unread count

- Added `countUnreadNotificationsAsync()` to the database abstraction, Supabase adapter, and IoC container.
- AppState retrieves the count from `count_unread_notifications()` independently from notification history.
- Count state is account/role scoped in the persistent layout cache and is refreshed after reads, Realtime recipient events, foreground, reconnect, and account changes.

## SQL migration

- Filename: `MedSupply/supabase/migrations/202612210001_count_unread_notifications.sql`
- The migration is source work only and was not applied.
- It creates `public.count_unread_notifications()` as `SECURITY DEFINER`, fixed `search_path = ''`, with explicit `public` table qualification and `auth.uid()` recipient scoping.
- It rejects unauthenticated callers, counts unread recipient rows across the complete history, and returns `0` naturally when no rows exist.
- `PUBLIC` and `anon` execution are revoked; `authenticated` receive `EXECUTE`.

## Cache and lifecycle

- Existing account/role cache isolation is reused.
- Notification data remains cached under `<role>:<id>:notifications:*` keys.
- Channel cleanup occurs when account/role changes or AppStateProvider unmounts.
- Notification and unread-count requests use inflight/generation guards to reduce duplicates and stale responses.

## Validation

- `./node_modules/.bin/tsc --noEmit` passed with no output.
- No test framework exists in the repository, so no focused test suite was added.
- No remote Supabase connection or SQL application occurred.
- `database_schema.json` was not updated for this unapplied migration.
- No Expo, Docker, EAS, or application service was started.

## Files changed

- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/supabase/migrations/202612210001_count_unread_notifications.sql`
- `MedSupply/reports/step-3-7-4-realtime-unread-synchronization.md`

## Remaining deployment prerequisite

After migration 202612210001 is approved and applied, the repository's Step 3.7.4 follow-up should update `database_schema.json` only from deployed metadata.
