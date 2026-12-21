# Step 3.7.6.4 — Push Device Registration Diagnosis

## Exact Source Root Cause

The earlier shared registration fix was incomplete for reliable Android lifecycle behavior:

1. The authenticated account effect in `app_state.tsx` registered push devices, but its cleanup also called `deactivatePushNotificationsForAccount` whenever the account effect was cleaned up. React effect cleanup/re-mount behavior can therefore deactivate a newly registered device or race registration and deactivation.
2. Push diagnostic logs were gated by `__DEV__` or absent at critical stages, so an installed build exposed only React Native startup logs and hid the permission/token/RPC stages.
3. Registration had no account-scoped in-flight/deduplication guard. Repeated foreground, reconnect, token-change, and authenticated-account attempts could overlap.
4. The shared Supabase/IoC wiring has now been verified as using `register_push_device`; this wiring was not the remaining source-level lifecycle defect.

Runtime permission denial, native Firebase/FCM absence, or Expo token acquisition failure remain possible device/build conditions, but they can now be distinguished through the new stage logs.

## Files Changed

- `MedSupply/src/app/services/push_notifications.ts`
  - Added triggered/skipped, permission, token-acquisition, RPC started/succeeded/failed diagnostics.
  - Removed token and credential values from logs.
  - Added account-scoped in-flight registration deduplication.
  - Added same-account/same-token deduplication after successful registration in the process.
  - Preserved Android notification channel setup and EAS project-ID fallback.
- `MedSupply/src/app/state/app_state.tsx`
  - Removed push deactivation from the normal account effect cleanup so strict/lifecycle cleanup cannot deactivate a valid registration.
  - Kept logout/account-switch deactivation through the existing account-state branch.
  - Added a 1.5-second account readiness recheck after authenticated registration.
  - Retained foreground and network-reconnect registration rechecks.

No database objects or `database_schema.json` were changed.

## Runtime Flow

1. `AuthStateProvider` restores or accepts an Admin/Pharmacist session and sets `user`.
2. `AppStateProvider` observes `user.id` and `user.role`, logs an account registration trigger, and invokes `registerPushNotificationsForAccount`.
3. On Android, the service creates or validates `medsupply-default`, checks/request notification permission, resolves the EAS project ID, and acquires an Expo token.
4. The service invokes `Database.registerPushDeviceAsync` through the IoC `ProviderAwareDatabase`.
5. IoC delegates to `SupabaseProviderDatabase.registerPushDevice`.
6. Supabase calls RPC `register_push_device` with:
   - `p_push_token`: Expo push token
   - `p_platform`: `android`
   - `p_device_name`: `android-<account-id>`
7. The deployed RPC contract accepts the authenticated Admin/Pharmacist account and upserts the token into `admin_push_devices`.

The RPC signature matches `database_schema.json`: text push token, `public.admin_push_platform`, nullable text device name, with authenticated execute permission.

## Expected Diagnostic Messages

- `[push] registration triggered`
- `[push] registration triggered; skipped duplicate`
- `[push] registration skipped` with a safe reason
- `[push] permission result`
- `[push] permission request result`
- `[push] permission check failed`
- `[push] Expo push token acquired`
- `[push] Expo push token acquisition failed`
- `[push] RPC started { rpc: 'register_push_device', platform: 'android' }`
- `[push] RPC succeeded`
- `[push] RPC failed` with a redacted, truncated safe error
- `[push] RPC skipped duplicate`

No push token, access token, anon/service key, or JWT is logged.

## Android Native Build Requirement

A new native build is required to deliver the source fixes if the currently installed build was created before `expo-notifications` and the plugin/native module were included, or if it does not contain the notification native implementation. The source now adds no native package, but the existing package/plugin should be present in a rebuilt or updated native binary.

No standalone `googleServicesFile` entry or `google-services.json` is present in the inspected source. Android FCM credentials or Expo-managed Android credentials must be verified on the build/EAS side. A source-only rebuild cannot prove or repair missing native/FCM credentials; use the actual Android build/EAS configuration and device logs for that verification.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in changed push/state/IoC/Supabase files.
- `npm run check-ioc-database`: attempted, but could not execute because the host Node runtime requires newer glibc libraries (`GLIBCXX_3.4.29`, `GLIBC_2.29/2.32/2.33/2.34`).
- No Supabase remote connectivity, RPC execution, Expo server, Docker, or EAS command was run.

## Remaining Manual Verification

1. Reinstall/rebuild if the installed APK predates the notification native module or plugin.
2. Grant Android notification permission.
3. Open as Admin and inspect ADB for the ordered `[push]` stages.
4. Confirm `Expo push token acquired` and `RPC started` appear.
5. Confirm `RPC succeeded` appears and that `admin_push_devices` gains one active row for the account.
6. If token acquisition fails, preserve the native error reason and verify FCM/project credentials.
7. If permission is denied, registration correctly skips until permission is granted or the app reconnects/returns to foreground.
