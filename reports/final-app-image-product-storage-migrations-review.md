# Final App Image Storage and Central Product Image Migration Review

## Scope

Prepared two final, unapplied migrations and compared them with migration source and the available schema snapshot. No deployed database object or application source file was modified.

## Deliverable migrations

1. `MedSupply/supabase/migrations/202612130005_app_image_storage.sql`
2. `MedSupply/supabase/migrations/202612130006_product_image.sql`

## Migration 1: App image storage

### Database change

- Adds `public.profiles.profile_picture text` with `if not exists`.
- Adds constraint `profiles_profile_picture_url` for null/blank/HTTP(S) values.
- Creates or updates public bucket `app-images` with a 5 MB limit and JPEG/PNG/WebP MIME types.
- Adds separate Storage policies for profile, provider, product, and public reads.
- Replaces `medsupply_apply_pharmacist_patch(uuid, jsonb)` to accept and persist `profile_picture`.

### Storage policy behavior

| Folder | Insert | Delete | Read |
|---|---|---|---|
| `profile/{uid}/...` | Authenticated matching UID | Authenticated matching UID | Public |
| `providers/{uid}/...` | Admin + matching UID owner segment | Admin + matching UID owner segment | Public |
| `products/{uid}/...` | Admin + matching UID owner segment | Admin + matching UID owner segment | Public |

Policy expressions use:

- `storage.foldername(name)[1]` for the first path segment
- `storage.foldername(name)[2]` for the UID segment
- `(select auth.uid())::text` for owner validation
- `public.is_admin()` for provider/product authorization

Existing policy names dropped by this migration are limited to known app-image draft names. The private registration bucket and its policies are not changed.

### Profile RPC compatibility

Source-migration evidence shows:

- `medsupply_apply_pharmacist_patch(uuid, jsonb)` accepts the patch JSON and applies profile fields.
- `update_my_profile(jsonb)` locks and validates the caller profile, then delegates to the patch helper.
- `admin_update_pharmacist_profile(uuid, jsonb)` requires Admin access, verifies the target, and delegates to the patch helper.

The revised helper preserves the signature, helper-level patch key validation, Pharmacist role guard, existing profile fields, and area/pharmacy registration image behavior. It adds only `profile_picture` to the whitelist and update set.

`public.is_admin()` source evidence is a stable, SECURITY DEFINER SQL helper that reads the current authenticated profile role.

## Migration 2: Central product image

- Adds nullable `public.products.image_url text` with `if not exists`.
- Adds constraint `products_image_url_url` for null/blank/HTTP(S) values.
- Does not add image fields to `product_offers`.
- Does not modify offer RPCs or offer behavior.
- Preserves all existing product rows and existing product fields.

## Source-verified objects

Source migration evidence confirms:

- `profiles` exists and has registration image fields but no source-migration `profile_picture` column.
- `medsupply_apply_pharmacist_patch(uuid, jsonb)` exists in the identity migration.
- `update_my_profile(jsonb)` and `admin_update_pharmacist_profile(uuid, jsonb)` exist and delegate to the patch helper.
- `public.is_admin()` exists and is a SECURITY DEFINER helper.
- `storage.buckets` and `storage.objects` policy conventions exist.
- Private bucket `pharmacy-registration-images` exists with 5 MB and JPEG/PNG/WebP limits.
- `public.providers.image_url` exists.
- `public.products` exists and does not contain `image_url` in migration source.
- `public.product_offers` exists and has no image field in migration source.

## Deployed database verification status

A live read-only REST/Storage inspection was not available in this task environment with sufficient credentials. The terminal-based anonymous connection was able to reach Supabase auth settings only, but it did not provide authenticated database metadata or Storage policy inspection.

Therefore:

- Live deployed `profiles.profile_picture` existence: not verified.
- Live exact deployed helper/wrapper definitions: not verified.
- Live `public.is_admin()` behavior: source-verified only.
- Live `app-images` bucket: not verified.
- Live Storage policy names/conflicts: not verified.
- Live `products.image_url` existence: not verified.
- Live constraints/dependencies: not verified.

No claim is made that deployed objects match migration/source files.

## Snapshot-versus-source differences

Available `database_schema.json` source contains:

- `profiles.pharmacy_image_urls`, but no `profile_picture`
- `providers.image_url`
- `products` columns, but no `image_url`
- `product_offers` fields, but no image URL

The snapshot must not be treated as proof of the live deployed schema. It should be refreshed from the deployed database after approved migrations.

## Compatibility and security risks

1. The live exact helper or wrapper definition may differ. Applying `create or replace` requires the exact signature and successful privileges/dependencies.
2. Storage policy names or unrelated `storage.objects` policies may already exist; only known app-images names are dropped, so a different broad policy could still grant access and needs live review.
3. Public bucket reads expose provider, product, and profile objects to unauthenticated/public callers.
4. Provider/product upload and delete require both Admin role and UID-folder ownership. This is stricter than ordinary Admin folder independence; it matches the requested existing upload path.
5. `profile_picture` URL validation accepts any HTTP(S) URL, not only `app-images` URLs.
6. `products.image_url` validation accepts any HTTP(S) URL, not only `app-images` URLs.
7. Existing profile/provider/product replacement objects are not cleaned up by these migrations.

## Recommended migration application order

1. Live-inspect deployed objects and exact helper definitions.
2. Apply `202612130005_app_image_storage.sql` first.
3. Verify profile helper, bucket, bucket mode, and Storage policies.
4. Apply `202612130006_product_image.sql` second.
5. Refresh `database_schema.json` from the deployed database.
6. Perform authenticated Admin/Pharmacist Storage tests and profile RPC tests.

Do not apply 006 until 005 is deployed and profile/bucket behavior is known if deployment tooling groups migrations automatically.

## Explicit confirmation

No SQL was applied. No deployed table, column, RPC, bucket, or policy was modified. No application source file was modified.

## Translation keys

No translation keys were added or modified. `MedSupply/src/app/i18n.ts` was not changed.
