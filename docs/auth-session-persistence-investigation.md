# MedSupply Authentication Session Persistence Investigation

## Scope

Investigation-only trace of startup session restoration, profile loading, auth-state listeners, logout calls, and Login routing. No authentication behavior was changed; temporary diagnostic logging was added for future runtime reproduction.

## 1. Authentication startup flow

### Supabase client

- `src/lib/supabase.ts`
- Creates the client with:
  - `persistSession: true`
  - `autoRefreshToken: true`
  - `detectSessionInUrl: false`
  - custom AsyncStorage storage for React Native
  - browser `localStorage` fallback for web
- Native storage reads/writes fall back to a memory map if AsyncStorage throws.

### Auth provider startup

- `src/app/state/auth_state.tsx` → `AuthStateProvider`
- Sets `user = null` and `isRestoring = true` initially.
- Starts `authService.restoreSession()` immediately in `useEffect`.
- Subscribes to `supabase.auth.onAuthStateChange` in the same effect.
- Only `SIGNED_OUT` clears `user` directly.
- `SIGNED_IN` and `TOKEN_REFRESHED` both call `restoreSession()` again.

### Session restoration

- `src/app/models/auth_service.ts` → `restoreSession()`
- Calls `supabase.auth.getSession()`.
- If no session exists, returns `null`.
- If a session exists, calls `getAuthorizedProfile()`.

### Profile restoration

- `getAuthorizedProfile()` calls `supabase.auth.getUser()` first.
- It then queries `profiles` by `authUser.id` using `.maybeSingle()`.
- It validates role and pharmacist account status.
- Profile/RLS or network errors are thrown as ordinary restoration errors.

### Root routing

- `src/app/index.tsx` → `RoleBasedApp`
- While `isRestoring`, it renders an authenticated-restoration placeholder.
- When `isRestoring` becomes false:
  - `user === null` renders `AuthLayout` (Login/Register).
  - Admin users render `AdminApp`.
  - Pharmacist users render `AppContent`.

## 2. Logout and unauthenticated code paths

1. **Restore profile failure**
   - `authService.restoreSession()` catches every profile/auth/profile-query exception.
   - It calls `supabase.auth.signOut()` and returns `null`.
   - This includes transient network failures, `getUser()` failures, profile RLS errors, missing profile data, and account-status exceptions.

2. **Login profile failure**
   - `authService.login()` validates the profile after password sign-in.
   - If profile validation fails, it calls `supabase.auth.signOut()`.
   - This is login behavior, but also shows that profile loading is currently coupled to session termination.

3. **Auth listener `SIGNED_OUT`**
   - `AuthStateProvider` sets `user` to `null` and `isRestoring` to false.
   - The root routing immediately switches to `AuthLayout`.

4. **Listener restore failure**
   - For `SIGNED_IN` or `TOKEN_REFRESHED`, listener restoration calls `restoreSession()`.
   - If `restoreSession()` rejects unexpectedly, the listener catches and sets `user = null`.

5. **Explicit logout**
   - `AuthStateProvider.logout()` calls `authService.logout()` and clears `user`.
   - Registration calls `authService.logout()` after `signUp`.

## 3. Race/timing findings

There are at least two overlapping startup operations:

1. Initial `authService.restoreSession()` in `AuthStateProvider.useEffect()`.
2. `onAuthStateChange` callback, which can also call `restoreSession()` on `SIGNED_IN`, `INITIAL_SESSION`, or `TOKEN_REFRESHED` depending on Supabase event delivery.

The code does not synchronize or compare these restoration requests. An older restore can remain active while a newer auth event occurs.

More importantly, profile loading currently contains a destructive fallback: one failed profile operation calls `signOut()`, then another callback or listener can clear the user. A delay around profile/RLS/network completion is therefore consistent with the observed approximately 10-second transition.

There is no explicit 10-second authentication timeout in the application source. The delay may come from the Supabase/Auth or network request lifecycle, token refresh timing, or a delayed auth listener callback. No source code timeout was found that deliberately logs out after 10 seconds.

## 4. Profile/auth separation

Profile loading is not currently separated from authentication validity:

- Any profile exception is treated as an invalid session during restoration.
- `restoreSession()` calls `signOut()` for missing profile, pending/rejected/inactive status, RLS denial, network failure, and `getUser()` failure.
- A profile query failure can therefore convert a valid Supabase session into `SIGNED_OUT`.
- Admin and Pharmacist handling share `restoreSession()` and `getAuthorizedProfile()`; Admin receives an early successful return, while Pharmacists additionally require an active account status.

This is the most likely root-cause category, but it is not established as the confirmed runtime root cause without evidence from a user session.

## 5. RLS/profile evidence

- `profiles_select_own` permits a user to select the profile row with `auth.uid() = id`.
- Admin profiles are also covered by `profiles_select_admin_all` via `is_profile_admin()`.
- Profile update restrictions do not affect profile read restoration.
- The migration is consistent with own-profile reads, but cannot prove that the deployed database matches the migration or that it is reachable without runtime logs.

## 6. Temporary diagnostic logging added

Secret-free diagnostics were added to:

- `src/app/models/auth_service.ts`
  - restore started/completed
  - `getSession` session presence/error code
  - `getUser` verification and user ID
  - profile load/query completion/failure
  - login/profile failure and sign-out reason
  - explicit logout request/completion
- `src/app/state/auth_state.tsx`
  - startup restore start/resolution/rejection
  - auth listener event type
  - listener restore resolution/rejection
  - explicit logout caller
  - login accepted
- `src/app/index.tsx`
  - current restoring/user/role routing state

Diagnostic logs do not include access/refresh tokens, passwords, email addresses, or profile data.

## 7. Root-cause conclusion

A confirmed runtime root cause cannot yet be claimed. However, the code contains a clear destructive coupling that can explain the report:

- A valid Supabase session appears restored because the session is read successfully.
- Profile loading or profile validation then fails.
- `restoreSession()` calls `signOut()` regardless of whether the failure proves the session invalid.
- Supabase emits `SIGNED_OUT` or the restore callback resolves `null`.
- `RoleBasedApp` switches from authenticated UI to `AuthLayout`.

The 10-second timing is also consistent with a delayed auth listener or token/profile request, rather than an explicit app timeout.

## 8. Evidence still needed

Reproduce once on a real startup and collect the following logs:

1. `[DIAG][auth] restore session started`
2. `[DIAG][auth] getSession completed` with `hasSession: true/false`
3. `[DIAG][auth] profile load started`
4. `[DIAG][auth] session user verified` with user ID
5. `[DIAG][auth] profile load completed` or profile/query failure
6. `[DIAG][auth] restore profile failed; signing out` with the exact reason
7. `[DIAG][auth-state] listener event` for each event type
8. `[DIAG][auth-state] listener cleared user` if `SIGNED_OUT` occurs
9. `[DIAG][navigation] auth route state` at the transition

The decisive event is whether `restoreSession()` reaches `restore profile failed; signing out` or a real `SIGNED_OUT` occurs independently. A separate independent `SIGNED_OUT` would point to session/token refresh removal rather than profile failure.

## 9. Implementation section

### Root causes addressed

- Profile-loading failures no longer invalidate or sign out a valid Supabase session.
- Authentication, profile availability, and account-status restrictions are represented separately.
- Session restoration uses a generation guard and an in-flight guard to prevent stale callbacks.
- Auth listener restoration is scheduled outside the Supabase callback.
- Native AsyncStorage no longer silently falls back to in-memory persistence.
- Storage, session, profile, listener, and logout diagnostics remain secret-free.

### Files and functions modified

- `src/lib/supabase.ts`: retained native and browser storage behavior; removed memory fallback and added storage status diagnostics.
- `src/app/models/auth.ts`: added typed restore results and profile/account error classes.
- `src/app/models/auth_service.ts`: separated session validity, profile loading, missing profiles, and account statuses in `getAuthorizedProfile()` and `restoreSession()`.
- `src/app/state/auth_state.tsx`: separated session/profile state and synchronized restoration with generation/in-flight guards.
- `src/app/index.tsx`: prevents Login rendering during restoration and routes temporary/missing/restricted profile states separately.

### Concurrent restoration behavior

- A newer restoration generation invalidates older completions.
- Duplicate restore calls are skipped while one is in flight.
- `SIGNED_IN`, `INITIAL_SESSION`, and `TOKEN_REFRESHED` schedule restoration outside the auth callback.
- `SIGNED_OUT` immediately clears local auth/profile state and invalidates older restoration work.
- Explicit logout increments the restoration generation before signing out.

### Native persistence verification

Source verification confirms native storage uses AsyncStorage with `persistSession: true`, `autoRefreshToken: true`, and no memory fallback. Actual application-restart persistence has not been runtime-tested in this pass.

## 10. Invalid refresh-token fix

The exact Supabase error `Invalid Refresh Token: Refresh Token Not Found` is now recognized as a confirmed invalid-session condition.

Targeted behavior:

- `getUser()` recognizes refresh-token-not-found and invalid-refresh-token errors.
- Direct restore catches recognize the same error text/class.
- The stale session is cleared through `supabase.auth.signOut()` and local auth state becomes unauthenticated.
- Network/profile temporary failures do not trigger this stale-token branch.
- Valid refresh success continues through `TOKEN_REFRESHED` handling normally.

No UI, profile, or registration behavior was changed beyond stale-session cleanup.

Runtime verification still required:

- Reopen a device/app session after deleting or invalidating the refresh token.
- Confirm the SDK emits `SIGNED_OUT` or the targeted invalid-refresh result.
- Confirm AsyncStorage session data is removed and Login is displayed without a repeated refresh error loop.

### Restoration synchronization review

A race bug was present in the initial guard implementation: a newer auth event arriving during an older restore incremented the generation and was skipped by the in-flight guard, with no guaranteed follow-up restoration.

The implementation now uses both a generation guard and a single latest-pending restore slot:

- If restoration is in flight, the newest auth event reason is stored in `pendingRestoreReason`.
- The in-flight restore may finish, but stale state is rejected by generation mismatch.
- `finally` releases the in-flight lock and schedules exactly one rerun using the latest pending reason.
- `SIGNED_OUT` clears the pending reason, invalidates the generation, and clears local auth/profile state.
- Cleanup increments the generation and unsubscribes the listener.

This ensures event B arriving during event A cannot be lost. Event A cannot overwrite event B because `generation !== restoreGeneration.current` prevents stale state application. The latest event reruns after event A completes and then owns the state.

### Native AsyncStorage verification

- Installed package: `@react-native-async-storage/async-storage` **2.2.0**.
- Expo SDK is **58.0.13**, and Expo's bundled native module record declares AsyncStorage **2.2.0**.
- This package and version use the standard `getItem(key)`, `setItem(key, value)`, and `removeItem(key)` API expected by Supabase's storage adapter.
- The Supabase adapter uses exactly those supported methods for native reads, writes, and removals.
- The earlier native in-memory fallback has been removed.
- A failed native read reports `native-unavailable` and a secret-free diagnostic.
- A failed native write/remove throws rather than reporting success and is reported diagnostically.
- Browser behavior continues to use `localStorage` and is separate from native AsyncStorage behavior.

### Persistence test limitation

Package compatibility and storage API usage are verified at source/package level. Actual native persistence across application restarts requires an Android/iOS runtime because AsyncStorage native-module linkage and persistence cannot be proven only by source inspection.

### Final targeted diagnosis

- Restoration race: fixed by latest-pending rerun and stale-generation rejection.
- Native package compatibility: verified as Expo-bundled 2.2.0 with supported API methods.
- Native storage failure handling: fixed to surface failures rather than silently fall back to memory.
- Actual restart persistence: not runtime-verified in this pass.

## 11. Pending pharmacist account behavior investigation

### Result

The current Pending screen behavior is intentional from a status-routing perspective. It is not stale status mapping:

- `getAuthorizedProfile()` maps `profiles.account_status` into `User.accountStatus`.
- Pending, rejected, and inactive pharmacist profiles are returned as authenticated `User` objects rather than converted into invalid sessions.
- `AuthStateProvider.restore()` sets `sessionPresent = true`, `user = restored user`, and `profileStatus` to `pending` for the restricted status.
- `RoleBasedApp` checks `profileStatus === 'pending'` and renders the Pending/approval state instead of `AppContent`.
- Login uses the same account-status mapping and sets the pending `profileStatus` in `AuthStateProvider.login()`.

### Approval propagation

Admin approval executes `approve_pharmacist_registration`, which updates `profiles.account_status` to `active` in the database.

The target pharmacist session is not automatically notified because:

- Profile approval is performed by a separate Admin session.
- The pending pharmacist has no Supabase Realtime subscription for profile changes.
- `onAuthStateChange` handles auth events only; profile status changes do not emit `SIGNED_IN`, `INITIAL_SESSION`, or `TOKEN_REFRESHED` for the pharmacist.
- The pending route does not poll `retryProfile()` or call profile restoration automatically.
- The existing listener does not handle `USER_UPDATED`, although that event is available in the installed Supabase auth types.

Therefore, after approval, the existing app remains on Pending until it performs a new profile restoration (for example, app restart or a future manual retry) and only then changes to active/application state.

### Smallest proposed correction

No approval bypass or database change is needed. The smallest app correction would be one of:

1. Add a manual or automatic refresh action to the pending route that calls `retryProfile()`, or
2. Add a periodic pending-status check with `restore('pending-status-refresh')` and a non-disruptive interval, or
3. Listen for `USER_UPDATED` only if a profile update reliably generates that event and then rerun profile restoration.

The recommended smallest implementation is a manual "Check status" action using the existing `retryProfile()` API, optionally followed by a conservative polling interval. This preserves approval restrictions and updates the same `profileStatus`/`user` state when the profile becomes active.

No changes were made in this investigation.