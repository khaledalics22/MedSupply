# Pharmacist Registration `area_id` Persistence Report

## Changed files

- `src/app/models/auth_service.ts`
  - Adds `role: 'pharmacist'` to registration sign-up metadata.
  - Adds `area_id: input.areaId` to registration sign-up metadata.
  - Removes the separate client-side `profiles.update({ area_id })` operation.
  - Preserves sign-out, pending account status, and registration image upload behavior.
- `supabase/migrations/202612060002_registration_area_metadata.sql`
  - Replaces `public.handle_new_user()` in a new migration only.
  - Never modifies an existing migration.

## Migration behavior

The migration recreates `public.handle_new_user()` with two metadata values:

- `role`
- `area_id`

The trigger reads `role` and only accepts `area_id` when the metadata role is `pharmacist`.

For Pharmacist registrations:

- Reads the active-area ID from `raw_user_meta_data ->> 'area_id'`.
- Returns an inactive or missing ID as invalid by checking `egypt_areas.is_active = true` and the existing foreign-key relationship.
- Inserts the ID into `profiles.area_id` in the same profile INSERT used to create the pending Pharmacist account.

For Admin or metadata without the Pharmacist role:

- Sets `profiles.area_id` to `NULL`.
- Preserves the existing `profiles.role = 'pharmacist'` profile creation behavior for the current registration trigger; Admin accounts are not created by this registration flow.

The trigger retains its existing profile fields, pending account status, security-definer role, search-path setting, and execute privileges.

## Why this is safe with email confirmation

Supabase calls the `handle_new_user()` trigger on Auth user creation, before a confirmed session is required. Therefore, `area_id` is included by the database trigger regardless of whether email confirmation is enabled or disabled.

The separate client-side profile update is not required and has been removed.

## Registration image upload limitation

Registration image uploads remain subject to email-confirmation/session limitations.

When email confirmation is enabled and `signUp()` does not return an authenticated session, the existing client-side `profiles.update({ pharmacy_image_urls })` and `Storage.upload()` operations may not run successfully because they depend on the current authenticated user/session and existing RLS/policies.

This task does not modify registration image upload logic. The `area_id` fix is independent and works through the profile trigger for both email-confirmation configurations.
