# Local Image Selection Update

## Scope

Replaced URL text entry for app picture fields with device gallery selection using `expo-image-picker`.

## Files changed

- `MedSupply/src/app/components/local_image_picker/index.tsx`
- `MedSupply/src/app/components/local_image_picker/styles.ts`
- `MedSupply/src/app/layouts/profile_layout/index.tsx`
- `MedSupply/src/app/layouts/store_form_layout/index.tsx`
- `MedSupply/src/app/layouts/manufacturer_form_layout/index.tsx`
- `MedSupply/src/app/layouts/product_form_layout/index.tsx`
- `MedSupply/src/app/layouts/provider_form_layout/index.tsx`

## Implemented behavior

- Users can grant photo-library permission and choose one image from local device storage.
- The selected image is previewed in the form.
- Existing selected images can be removed.
- URL text entry fields are no longer used for Profile, Store, Manufacturer, Provider, or Product images.
- Existing localized image labels and image/upload feedback keys are reused; `i18n.ts` was not modified.

## Storage behavior

The selected local URI is passed into the existing image/profile fields. This update does not create database migrations, storage buckets, upload policies, or new database columns.

## Validation

- VS Code diagnostics: no errors in changed files.
- `./node_modules/.bin/tsc --noEmit`: passed.
- No live image-picker, upload, or cross-device persistence test was performed.

## Remaining limitations

- Device local URIs are not remotely uploaded or guaranteed to persist across app reinstall, device, or server session.
- Remote persistence requires an approved storage-bucket/upload contract and signed/public URL handling.

## Picture loading fix

- Local picker now returns a persistent `data:` URI with base64 image content instead of a transient device/file URI.
- Store and Manufacturer `image_url` fields can now receive a renderable selected image value.
- Profile pictures are stored locally in AsyncStorage by user ID and rendered in the Profile avatar.
- Profile avatar loading now uses local AsyncStorage data, with existing profile state as fallback.

## Remote storage implementation

- Added `MedSupply/src/app/models/image_storage.ts` to upload selected base64 images to the public `app-images` Supabase Storage bucket.
- Store, Manufacturer, Provider, Product, and Profile save flows upload selected data URIs before database/RPC writes.
- Database/provider/profile fields receive public remote URLs, not base64 data URIs or local device paths.
- Existing HTTP URLs remain accepted and are not re-uploaded.
- Added migration `MedSupply/supabase/migrations/202612130005_app_image_storage.sql` for the public bucket and profile-picture column.
- The migration has not been applied or deployed to Supabase and `database_schema.json` has not been refreshed.
