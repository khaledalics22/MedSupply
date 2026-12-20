# Android Push Registration Root-Cause Investigation

## Files Changed
- `MedSupply/src/app/models/supabase_database.ts`
  - Added the role-neutral `registerPushDevice` adapter calling the deployed RPC `register_push_device`.
  - Added `deactivateAdminPushDevice` compatibility routing through `deactivate_push_device`.
- `MedSupply/src/app/state/app_state.tsx`
  - Added account registration rechecks when the app becomes active or network reconnects.
- Existing changes in `push_notifications.ts` retain EAS project-ID fallback and always-attempt RPC registration.

## Root Cause
The shared IoC push-registration path existed, but `SupabaseProviderDatabase` had no `registerPushDevice` implementation. It also lacked the legacy `deactivateAdminPushDevice` implementation. Static diagnostics found both missing Supabase provider methods. This could prevent Android/Admin/Pharmacist registration at runtime even though the database RPC existed.

The root fix is now complete at source level: shared registration reaches `register_push_device`, and the legacy Admin compatibility deactivation path routes through `deactivatePushDevice`.

## Android Prerequisites
- `expo-notifications` is declared in `package.json` and configured in `app.json`.
- `app.json` contains the EAS project ID `172d4cf4-26e6-4182-9dfe-436fd5292d8e`.
- No `google-services.json` or `googleServicesFile` configuration was found.
- Android Firebase/FCM configuration may still be required by a standalone build or by the installed native build.
- Permission denial, session timing, Expo token acquisition failure, or an old native build remain possible runtime causes and cannot be confirmed without device logs.
- A native rebuild is not proven necessary by this source inspection. It is required only if the installed build lacks the `expo-notifications` native module/plugin or Android/Firebase credentials.

## Database and Security
- RPC used for registration: `register_push_device`.
- RPC used for deactivation: `deactivate_push_device`.
- Shared registration/deactivation remains authenticated-account scoped and uses existing RLS/security-definer boundaries.
- No SQL was applied and no remote Supabase database was accessed.
- `database_schema.json` was not changed.

## Validation
- `./node_modules/.bin/tsc --noEmit`: passed with no output.
- VS Code diagnostics: no errors in the modified notification/state/ioc/Supabase files.

## Translation Keys
- None.

## Remaining Verification
- Observe `[push] registered` or `[push] registration failed` logs on a real Android session.
- Confirm Android notification permission is granted.
- Confirm the installed build contains the notification native module and correct Firebase/FCM setup.
- Confirm a row appears in `admin_push_devices` for both Admin and Pharmacist accounts only after runtime RPC verification.
