# Profile Update PGRST204 Fix

## Issue

Profile saving failed with `PGRST204` because the app attempted to update a nonexistent `profiles.profile_picture` column.

## Source finding

- `profile_picture` is not present in `database_schema.json` or the current profile migrations.
- The existing profile patch RPC is `public.update_my_profile(jsonb)`.
- The RPC accepts `full_name`, `phone`, `pharmacy_name`, `pharmacy_address`, `pharmacy_image_urls`, and `area_id`.

## Fix

- Removed the nonexistent `profile_picture` column update.
- Changed profile updates to call `public.update_my_profile` with only supported RPC keys.
- Preserved full name, phone, pharmacy name, and pharmacy address updates.
- No database object or migration was changed.

## Files changed

- `MedSupply/src/app/models/auth_service.ts`

## Validation

- VS Code diagnostics: no errors in changed files.
- `./node_modules/.bin/tsc --noEmit`: passed.
- Live deployed RPC behavior was not tested.

## Remaining limitation

- Selected profile pictures are local UI selections and are not uploaded/persisted remotely. They are no longer sent to the nonexistent profile column.
