# Step 3.7.6 — OS Push Notifications and Admin Realtime

## Root cause: missing OS push delivery

The notification database and in-app Realtime state existed, but the Expo application had no `expo-notifications` dependency, permission/token registration lifecycle, or foreground handler. The outbox was persisted but no server worker consumed it. The native dependency installation failed locally with `EACCES` while modifying existing `node_modules`, so the package declaration is prepared but the physical install could not be completed in this environment.

## Mobile implementation

Added:

- `expo-notifications` dependency declaration in `package.json`.
- `expo-notifications` plugin in `app.json`.
- Shared push service: `MedSupply/src/app/services/push_notifications.ts`.
- Shared AppStateProvider registration, token-change, account-switch, logout, and foreground lifecycle hooks.
- Foreground notifications are intentionally not displayed because the app handles its own notification center state; the OS notification channel is still configured for background delivery.
- Existing database registration/deactivation RPCs are reused through `iocContainer` and `Database`/`SupabaseProviderDatabase`.

Token registration:

- Runs after an authenticated account is available.
- Requests OS notification permission only after authentication.
- Gets an Expo push token using the configured EAS project ID.
- Registers the token through `registerPushDevice`/legacy Admin compatibility RPC behavior.
- Stores the local device ID/token under an account-role scope.
- Re-registers on token changes and account switches.
- Deactivates the account-owned device on logout/account cleanup.

## Server worker

Added an Expo Push API server worker:

- `MedSupply/supabase/functions/process_push_outbox/index.ts`
- `MedSupply/supabase/functions/process_push_outbox/config.toml`

The worker is intended to run from a scheduled server-side invocation. It:

- Requires `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, and `PUSH_WORKER_CRON_SECRET` server environment values.
- Claims outbox rows through `claim_push_outbox` and sends Expo push tickets.
- Records delivered/failed status through `complete_push_outbox`.
- Uses exponential retry delays and a 20-attempt limit.
- Reclaims stale `sending` rows after 10 minutes.
- Disables permanently invalid tokens for `DeviceNotRegistered`/invalid credential tickets and receipt errors.
- Uses no mobile secrets.

## SQL migration

Added:

- `MedSupply/supabase/migrations/202612210003_push_outbox_delivery_rpcs.sql`

It prepares worker-only `claim_push_outbox` and `complete_push_outbox` RPCs, fixed `search_path`, service/session checks, outbox retries, stale-claim recovery, and grant restrictions. It remains unapplied.

## Admin dashboard realtime root cause and fix

The dashboard cache was being invalidated by profile/order/offer events, but stale cache entries and inflight cache state could leave `useLazyLayoutCache` from reloading until TTL/revalidation conditions were met. The shared AppState callback now clears relevant dashboard cache prefixes and inflight entries before revalidating the active layout.

Event flow:

- Supabase Realtime profile/order/offer event → shared channel callback.
- AppState identifies the Admin role and affected table.
- It clears exact Admin cache prefixes:
  - `admin:pharmacists:`
  - `admin:pharmacist-detail:`
  - `admin:orders:`
  - `admin:order-detail:`
  - `admin:offers:`
  - `admin:offer-detail:`
  - `admin:provider-detail:`
  - `admin:products:`
  - `admin:dashboard:`
- `revalidateActiveLayout(admin:dashboard, role:id)` triggers the dashboard's existing lazy cache loader.
- The dashboard RPC/count aggregation reload remains database-side and existing UI data state updates without navigation.

The Admin subscription now subscribes broadly to `profiles` and `orders` with RLS, allowing pending insertions and status/removal transitions to invalidate the dashboard. `product_offers` remains included for offer and stock/availability cache refreshes.

## Deployment order

1. Apply `202612210001_count_unread_notifications.sql` if not already applied.
2. Apply `202612210002_pharmacist_offer_realtime_invalidation.sql` if not already applied.
3. Apply `202612210003_push_outbox_delivery_rpcs.sql`.
4. Configure Supabase Edge Function secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `PUSH_WORKER_CRON_SECRET`
5. Deploy the `process_push_outbox` Edge Function from source.
6. Schedule the worker over HTTPS with `PUSH_WORKER_CRON_SECRET` as the bearer secret.
7. Build a native app and configure Expo/EAS push credentials:
   - Android: Firebase Cloud Messaging credentials for the configured EAS project/app package.
   - iOS: APNs key/certificate for the Apple app identifier.
   - EAS project ID must remain `172d4cf4-26e6-4182-9dfe-436fd5292d8e` or be updated consistently.
8. Install the Expo Notifications native dependency in the native build environment and rebuild the app; Expo Go limitations may prevent real push delivery.

## Validation

- `./node_modules/.bin/tsc --noEmit` passed.
- JSON configuration files parsed successfully.
- Static SQL and Edge source reviewed.
- No test framework exists; no tests were added or run.
- No database or remote service was contacted.
- No migration was applied.
- No Expo/Docker/EAS/application server was started.
- `database_schema.json` was not modified.
- `i18n.ts` was not modified.

## Remaining blockers

- Native `expo-notifications` installation is not complete because the existing workspace `node_modules` returned `EACCES` during npm install.
- OS delivery requires native rebuild, FCM/APNs credentials, Expo/EAS project configuration, worker deployment, secrets, and scheduled invocation.
- These deployment/runtime prerequisites are outside local source validation and remain unverified.
