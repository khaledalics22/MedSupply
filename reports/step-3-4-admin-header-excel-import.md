# Step 3.4 - Add Import from Excel to Main Admin Header

## Changed Files

- `src/app/layouts/admin_layout/index.tsx`
  - Added an `onImportFromExcel` callback prop.
  - Added the Import from Excel action to loading, error, and normal dashboard headers.
  - Reused the existing `importFromExcel` localization key.
- `src/app/layouts/admin_layout/styles.ts`
  - Added a compact circular `importButton` style matching the profile action.
- `src/app/index.tsx`
  - Extended the Excel import origin union with `dashboard`.
  - Wired the main dashboard action to open `offer-excel-import` with no preselected provider.
  - Preserved existing Offers Management and Provider Details entry origins.
  - Back and successful import navigation use the stored origin.

## Navigation Behavior

- **Main Admin header:** opens the existing Excel importer with `initialProviderId` unset, allowing provider selection in the importer. Back or successful import returns to `dashboard`.
- **Offers Management:** opens the existing importer with no initial provider. Back or successful import returns to `admin-offers`.
- **Provider Details:** opens the existing importer with the provider already selected. Back or successful import returns to `provider-details`.
- Provider Details and Offers Management entry behavior remains unchanged.

## Implementation Scope

- Reused `AdminOfferExcelImportLayout` and its existing parsing, matching, duplicate resolution, create/add modes, validation, confirmation, and database methods.
- No importer or business logic was duplicated.
- No SQL, migrations, remote service calls, Expo, Docker, or `i18n.ts` changes were added.

## Translation Keys

- No new keys were added.
- Reused existing `importFromExcel` and `excelOfferImport` keys.

## Validation

- Ran `./node_modules/.bin/tsc --noEmit`.
- Result: passed with no TypeScript output or errors.
