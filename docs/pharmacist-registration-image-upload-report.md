# Pharmacist Registration Multiple Image Upload Report

## Files modified

- `package.json` / `package-lock.json` — added `expo-image-picker ~58.0.10`.
- `app.json` — configured the image picker photo permission.
- `src/app/layouts/auth_layout/index.tsx` — added optional multi-image selection, preview grid, and remove controls.
- `src/app/layouts/auth_layout/styles.ts` — added image picker and preview styles.
- `src/app/models/auth.ts` — added selected-image and profile-image URL types.
- `src/app/models/auth_service.ts` — added image reading/upload and profile URL association during pharmacist registration.
- `supabase/migrations/202612030001_pharmacist_registration_images.sql` — added private Storage bucket and profile URL array support.

## Image-picker approach

- Library: `expo-image-picker` 58.0.10.
- Native registration uses `launchImageLibraryAsync` with `allowsMultipleSelection: true`, `selectionLimit: 0`, and no editing/crop.
- Selection is unlimited; no arbitrary maximum was imposed.
- Users can run the picker repeatedly to append more images.
- Local URIs remain selected until submission; individual previews can be removed before submission.

## Storage and profile association

- Supabase Storage bucket: `pharmacy-registration-images`.
- The bucket is private.
- Images are uploaded under `<authenticated-user-id>/<timestamp>-<index>.<extension>`.
- Uploads use JPEG/PNG/WebP content types and a 10 MB per-file migration limit.
- `profiles.pharmacy_image_urls` stores the uploaded storage paths as a `text[]` array.
- Upload occurs after Supabase `signUp` creates the authenticated user and profile lifecycle, before the existing registration sign-out.
- If image upload or profile URL association fails, registration throws and does not show a successful registration result.

## Database/storage change

A database/storage change was necessary:

- The existing `profiles.profile_picture` field is singular and cannot represent multiple documents.
- Added `profiles.pharmacy_image_urls text[]`.
- Added private Storage bucket/policies for own-user upload/view/delete and Admin viewing.
- No authentication, account-status, or approval workflow was changed.

The migration must be applied to the connected Supabase project before image upload works.

## Exact component translation keys

The implementation intentionally does not modify `i18n.ts`. Add these keys to both language dictionaries manually:

- `pharmacyImagesLabel`: `Insert Pharmacy Picture, a bill, license, location code`
- `addPharmacyImages`: `Select images`
- `addMorePharmacyImages`: `Add more images`
- `removeImage`: `Remove`
- `imageUploadFailed`: `Some pharmacy images could not be uploaded. Registration was not completed.`

Arabic values already used by the component as temporary component-local fallbacks:

- `pharmacyImagesLabel`: `Insert Pharmacy Picture, a bill, license, location code`
- `addPharmacyImages`: `اختيار الصور`
- `addMorePharmacyImages`: `إضافة المزيد من الصور`
- `removeImage`: `إزالة`
- `imageUploadFailed`: `تعذر رفع بعض صور الصيدلية. لم يتم إكمال التسجيل.`

## Validation status

Source validation:

- `expo-image-picker` is resolved as 58.0.10 and matches the Expo SDK 58 bundled module family.
- Registration field and preview code has no TypeScript diagnostics.
- Registration still requires the existing full-name, email, phone, pharmacy name/address, password, and confirmation fields.
- Images are optional and do not participate in the existing validation.
- No image limit was imposed.

Runtime behavior not yet verified:

- Native permission prompt and device photo-library selection.
- Multi-image selection count and append behavior on Android/iOS.
- Preview removal behavior.
- Supabase bucket existence and migration application.
- Upload and profile URL association success/failure.
- Registration with no images.
- Registration with one image and with multiple images.

Profile reads now include `pharmacy_image_urls` so uploaded paths can be exposed to the application after migration.

## Final review corrections

### Admin authorization helper

- Verified `public.is_profile_admin()` exists in `202611240002_supabase_auth_profiles.sql`.
- It is `SECURITY DEFINER`, uses `set search_path = ''`, and checks `profiles.id = auth.uid()` plus Admin role.
- It is granted only to `authenticated` and revoked from `public` and `anon`.
- Reused directly in the Storage policy; no duplicate Admin helper was created.
- It is safe for Storage policy use and does not introduce RLS recursion in this context.

### Upload implementation corrections

- Every image now receives a UUID filename when Web Crypto is available, with a timestamp/random/index fallback.
- Upload still uses `upsert: false`.
- Earlier successfully uploaded objects are cleaned up if a later upload fails.
- Uploaded objects are cleaned up if profile URL association fails.
- `profiles.pharmacy_image_urls` receives paths only after all uploads succeed and profile association succeeds.

### Migration corrections

- Preserved private bucket `pharmacy-registration-images`.
- Preserved 10 MB file limit and JPEG/PNG/WebP MIME allowlist.
- Preserved `profiles.pharmacy_image_urls text[] NOT NULL DEFAULT '{}'`.
- Insert requires authenticated own-user folder access.
- Select allows own-folder access or existing `is_profile_admin()` access.
- Delete requires authenticated own-user folder access.
- No Admin UI or approval workflow was added.

### Migration readiness

The migration is ready to apply from a source perspective. It has not been applied to Supabase and runtime Storage behavior remains unverified.

## Final security check

### Storage objects

- No other migration-defined Storage policy grants access to `pharmacy-registration-images`.
- Insert requires authentication and an object path whose first folder is the authenticated UID.
- Select allows the object owner or an authenticated Admin through `public.is_profile_admin()`.
- Delete allows only the authenticated object owner.
- No update policy is created, and uploads use `upsert: false`.
- The bucket remains private.

### Profile RLS

- `profiles_select_own` restricts pharmacists to their own profile row.
- `profiles_update_own_safe_fields` restricts updates to `auth.uid() = id` and protects role/status/rejection fields; it permits ordinary columns such as `pharmacy_image_urls`.
- `profiles_select_admin_all` allows existing Admin authorization to read pharmacist profiles and image paths.
- The image migration does not broaden existing profile permissions.

### Security conclusion

No security correction was necessary. No migration was applied and no application code was changed in this review.

## Profile association 42501 investigation

### Exact application query

`src/app/models/auth_service.ts` performs:

```sql
update public.profiles
set pharmacy_image_urls = <uploaded-path-array>
where id = <authenticated-user-id>;
```

It is sent as a normal authenticated PostgREST update, not as an RPC.

### Exact privilege/policy findings

- The migration history does not grant `UPDATE` on `public.profiles` to `authenticated`.
- The migration history also does not grant column-level `UPDATE` on `pharmacy_image_urls`.
- `profiles_update_own_safe_fields` exists and is restricted to `auth.uid() = id`, but RLS does not remove PostgreSQL table/column privilege requirements.
- The existing `profiles_set_updated_at` trigger only sets `updated_at = now()` and does not reject the image array.
- The `profile_sensitive_fields_unchanged(role, account_status, rejection_reason)` helper compares the proposed sensitive values with the authenticated user’s current profile values. A column-only array update retains unchanged sensitive values and should satisfy this helper.

Therefore, the runtime 42501 is most directly explained by missing privilege on the `profiles` table or the `pharmacy_image_urls` column, not by an image upload or trigger failure. RLS may also deny because the policy/column privileges are absent, but PostgreSQL privilege denial is checked before the RLS policy and commonly produces exactly `42501` with `insufficient_privilege`.

### Proposed targeted migration

Do not apply this migration unless runtime SQL verification confirms the deployed database lacks the grant:

```sql
begin;

grant update (
  pharmacy_image_urls
) on table public.profiles to authenticated;

-- Optional table-level UPDATE only if a deployed database has no usable profile UPDATE grant:
-- grant update on table public.profiles to authenticated;

commit;
```

The preferred correction is the column-level grant above. If a table-level grant is already intentionally intended, it may be combined with the existing own-only RLS policy, but a broad table grant alone is not sufficient and should not replace RLS.

The existing `profiles_update_own_safe_fields` policy must remain unchanged. It continues to prevent modifications to role, account status, and rejection reason and restricts updates to `auth.uid() = id`. Admin permissions remain unchanged.

### Verification

As an authenticated pharmacist, verify:

1. Updating only `pharmacy_image_urls` for their own `id` succeeds.
2. Updating another user's `id`/profile is denied by RLS.
3. Attempting to update `role`, `account_status`, or `rejection_reason` is denied by `profiles_update_own_safe_fields`.
4. Admin profile SELECT behavior remains unchanged.

If the runtime database returns `42501` after the column grant, inspect deployed table/column privileges directly with `information_schema.role_table_grants`, `information_schema.role_column_grants`, and Supabase logs; the migration history alone cannot prove deployed privilege state.
