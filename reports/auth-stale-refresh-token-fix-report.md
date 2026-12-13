# Auth Stale Refresh Token Fix Report

## Objective

Harden session cleanup for stale or revoked Supabase refresh tokens that emit `SIGNED_OUT` or raise `AuthApiError: Invalid Refresh Token: Refresh Token Not Found`.

## Root issue

Supabase session restoration could encounter a refresh token that no longer exists on the server. Calling `supabase.auth.signOut()` directly could then also fail with the invalid-refresh-token error, leaving persisted auth storage and auth-state cleanup inconsistent.

The existing auth listener already clears state on `SIGNED_OUT`, but direct cleanup paths and explicit logout did not guarantee persisted-storage removal when the server sign-out call threw.

## Files changed

- `MedSupply/src/lib/supabase.ts`
- `MedSupply/src/app/models/auth_service.ts`

## Implemented change

- Added an explicit persistent auth storage key: `sb-<project-ref>-auth-token`.
- Added `clearSupabaseSession(scope)`:
  - Attempts Supabase server sign-out using `local`, `global`, or `others` scope.
  - Catches sign-out errors instead of rethrowing stale-token failures.
  - Always removes the persisted Supabase auth session from browser or AsyncStorage storage.
- Updated auth service invalid-session cleanup paths to use local cleanup.
- Preserved explicit logout as global scope.
- Invalid login, profile restore, session restore, and pending/missing profile paths no longer call `supabase.auth.signOut()` directly.

## Behavior

- Stale refresh tokens are treated as an invalid local session.
- Persisted auth storage is removed even if Supabase cannot revoke the token server-side.
- `SIGNED_OUT` listener state remains consistent and clears the authenticated UI state.
- Explicit logout remains server-global where Supabase succeeds, and also clears local storage on failure.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in the modified Supabase and auth service files.
- No Expo process was started.
- No tests or test files were created.
- Live refresh-token reproduction and actual logout behavior were not run.

## Remaining limitations

- If storage removal itself fails, the app logs the storage failure and cannot guarantee local persistence was cleared.
- Server-side refresh-token revocation cannot be verified without a live invalid-session reproduction.
