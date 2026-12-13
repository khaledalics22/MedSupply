# App Image Storage and Central Product Image Deployment

## Scope

Prepared and corrected both migrations for Supabase deployment. No SQL was applied because this environment has no Supabase SQL/deployment credential or CLI session.

## Files changed

- `MedSupply/supabase/migrations/202612130005_app_image_storage.sql`
- `MedSupply/supabase/migrations/202612130006_product_image.sql`
- `MedSupply/reports/app-image-storage-product-image-deployment.md`

No application UI or unrelated application source was changed.

## Security correction

`medsupply_apply_pharmacist_patch` was corrected to retain the same signature while adding caller authorization:

- Authentication is required.
- The caller may patch only their own Pharmacist profile or must be an Admin.
- Cross-Pharmacist self-modification is rejected.
- Direct execution is revoked from `public`, `anon`, and `authenticated`.
- Existing wrapper RPC execute privileges are preserved/granted for `update_my_profile` and `admin_update_pharmacist_profile`.

This makes the wrapper authorization behavior the supported path and prevents direct helper execution from becoming an authorization bypass.

## Migration 005

Prepared changes:

- Adds `profiles.profile_picture`.
- Adds a null/blank/HTTP(S) URL check constraint.
- Configures public bucket `app-images` with 5 MB limit and JPEG/PNG/WebP MIME types.
- Defines separate profile, provider, product, and public-read Storage policies.
- Extends `medsupply_apply_pharmacist_patch` and preserves wrapper compatibility.
- Leaves the private registration bucket and its policies untouched.

## Migration 006

Prepared changes:

- Adds nullable `products.image_url`.
- Adds a null/blank/HTTP(S) URL check constraint.
- Does not modify `product_offers` or offer RPCs.

## Deployment status

Not applied.

Deployment was not possible because the workspace has no Supabase CLI, PostgreSQL client, database URL, Supabase access token, service-role key, or project-reference deployment credential. The only available key is the public publishable app key, which cannot execute administrative SQL or Storage policy management.

## Verification status

Not executed against the live deployed database:

- Column definitions
- Live RPC definitions
- Bucket settings
- Storage policy definitions and role tests
- Profile update RPC behavior
- Central product image persistence
- Live image upload/delete tests

Migration source and `database_schema.json` were used for preparation, but neither was treated as proof of live deployment.

## Database schema snapshot

`MedSupply/database_schema.json` was not refreshed because deployed database access and successful migration deployment were unavailable.

## Remaining action

A database-administrator connection or Supabase access/session with SQL/Management API privileges is required to:

1. Apply migration 005.
2. Apply migration 006.
3. Verify deployed columns, RPCs, bucket, policies, and privileges.
4. Refresh `database_schema.json` from the deployed database.
