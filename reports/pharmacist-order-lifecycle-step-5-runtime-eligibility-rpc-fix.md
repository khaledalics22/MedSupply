# Step 5 Runtime Fix: Delivery Eligibility RPC

## Issue

The Web runtime reported:

`PGRST202: Could not find the function public.get_eligible_delivery_provider_ids without parameters in the schema cache`

## Investigation

- `MedSupply/src/app/models/supabase_database.ts` called `get_eligible_delivery_provider_ids` with no parameters.
- The legacy RPC name does not appear in the deployed-schema snapshot or the current migration set.
- The current migration and database snapshot expose `public.list_eligible_providers()` instead.
- `list_eligible_providers()` returns `id` and `provider_type` fields for active, non-deleted providers covered by the authenticated approved Pharmacist's location.

## Fix

Changed the shared delivery eligibility helper to call `list_eligible_providers()` and map:

- `provider.id` → eligible provider ID
- `provider.provider_type` → Store or Manufacturer set

No database object, migration, RLS policy, or privilege was changed.

## Files changed

- `MedSupply/src/app/models/supabase_database.ts`

## Validation

- VS Code diagnostics: no errors in the changed file.
- `./node_modules/.bin/tsc --noEmit`: passed.
- Live Supabase schema-cache/runtime verification was not performed.

## Remaining limitation

The application now uses the existing RPC contract visible in migrations and `database_schema.json`. If the deployed database has not applied migrations containing `list_eligible_providers()`, it will also need to be deployed; no database deployment was performed here.
