# Admin Provider Delivery Areas Report

## Objective and scope

Added delivery-area management to the shared Admin Provider Add/Edit form for both Stores and Manufacturers. No database objects or policies were changed.

## Files changed

- `MedSupply/src/app/layouts/provider_form_layout/index.tsx`
- `MedSupply/src/app/models/supabase_database.ts`

## Existing functionality reused

- `DeliveryCoverageSection` for governorate/city/area selection, duplicate/conflict normalization, remove actions, and RTL labels.
- `replace_provider_delivery_areas` for atomic replacement of provider coverage.
- `create_provider` and `update_provider` for provider record writes.
- Existing geographic tables: `egypt_governorates`, `egypt_cities`, `egypt_areas`.
- Existing `provider_delivery_areas` table.

## Add provider behavior

- The shared form requires at least one delivery coverage entry.
- Coverage supports governorate-wide, city-wide, and specific-area levels.
- The provider record is created first through `create_provider`.
- The created provider ID is then passed to `replace_provider_delivery_areas` with the selected coverage payload.
- Coverage entries are sent as `{ governorate_id, city_id, area_id }` with nullable city/area values according to hierarchy level.

## Edit provider behavior

- Existing coverage is loaded through `getStoreDeliveryCoverageAsync` or `getManufacturerDeliveryCoverageAsync` based on provider type.
- The existing `DeliveryCoverageSection` displays and allows removal/addition of coverage entries.
- Saving provider information first calls `update_provider`.
- The complete current coverage selection is then passed to `replace_provider_delivery_areas`, which replaces rather than partially removes existing coverage.
- Because unrelated provider fields are not removed from the edit changes, existing coverage remains unless the Admin explicitly changes it.

## Database compatibility correction

The shared form previously had no coverage integration. Existing coverage data-access methods referenced obsolete `store_delivery_areas` and `manufacturer_delivery_areas` table names. They now read the deployed `provider_delivery_areas` table using `provider_id`, for both Stores and Manufacturers.

No database objects were created or modified.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in the modified provider form or Supabase provider model.
- No migration was deployed.
- No Expo process or live database behavior was tested.

## Remaining limitations

- Provider creation and coverage replacement are separate RPC calls. If coverage replacement fails after provider creation, the provider record may already exist even though the save report is shown as an error. This is existing RPC behavior and would require an approved database transaction/RPC change to make fully atomic.
