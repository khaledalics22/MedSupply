# MedSupply Android Repeated Crash Investigation

Date: 2026-11-26

## Reported behavior

- Admin login and pharmacist approval work.
- Pharmacist registration works.
- After pharmacist login, the home layout briefly appears and the app closes.
- Reopening repeatedly closes the app instead of restoring a usable session.

## Existing configuration check

The Supabase URL and publishable key are now hardcoded in:

- `MedSupply/src/lib/supabase.ts`
- `MedSupply/scripts/check-supabase.js`

Both files are syntactically valid. The Supabase client no longer depends on local or build-time environment variables.

## Role-specific code path

After login, the app renders the pharmacist UI through `AppContent` in `MedSupply/src/app/index.tsx`. This is wrapped by `AppStateProvider`, which mounts the home layout and starts a pharmacist order query:

- `MedSupply/src/app/state/app_state.tsx` loads `getOwnOrdersAsync(user.id)` when `user.role === 'pharmacist'`.
- `MedSupply/src/app/models/supabase_database.ts` executes the `orders` query and maps returned rows.

The order-load promise is caught and does not throw through React. Therefore, the source does not show an obvious uncaught exception in this order-loading effect, but an incompatibility or native runtime failure in the mounted React Native view could still terminate the app.

## Most relevant code areas

1. `MedSupply/src/app/index.tsx` — pharmacist route and home content mounting.
2. `MedSupply/src/app/layouts/home_layout/index.tsx` — home `FlatList` and category rendering.
3. `MedSupply/src/app/components/app_header/index.tsx` — header rendering.
4. `MedSupply/src/app/components/advertisement_carousel/index.tsx` — dimensions and horizontal `ScrollView` mounting.
5. `MedSupply/src/app/state/app_state.tsx` — pharmacist session and order-loading effects.
6. `MedSupply/src/app/models/supabase_database.ts` — order and nested relationship mapping.
7. `MedSupply/src/app/state/auth_state.tsx` — session restoration and auth-state-change callbacks.

## Exact conclusion

The exact native or JavaScript crash cause cannot be established from source alone. The configuration issue is no longer present in source, and no static diagnostic is reported for the relevant files, but Android runtime logging is required to identify the fatal exception.

The fact that reopening repeatedly closes the app is consistent with persisted Supabase session restoration selecting the pharmacist home layout each time. Clearing app storage would force the login screen and help determine whether the crash is tied to persisted session restoration or to rendering the home layout.

## Required diagnostics

With the phone USB-connected and Android debugging enabled:

```text
adb logcat -v time *:E
```

Reopen the app and reproduce the pharmacist login. Capture lines containing:

- `FATAL EXCEPTION`
- `AndroidRuntime`
- `ReactNativeJS`
- `Invariant Violation`
- `TypeError`
- `Error:`

The first fatal exception and its surrounding stack trace are sufficient to identify the exact fix.

## Minimum isolation test

Clear MedSupply app storage from Android Settings, then open the app:

- If login then works and the app closes only after entering the pharmacist home layout, the crash is in the authenticated pharmacist render/session path.
- If it closes before login or even on the login screen, the problem is in startup/bundling/native dependencies rather than order/profile logic.

No database or migration changes are required for this diagnostic step.
