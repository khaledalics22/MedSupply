# Admin UI & Product/Offer Experience Improvements — Step 3

## Status

Implemented the available Step 3 changes in the existing Admin application. Provider and offer navigation, catalog product cards/details, shared product placeholders, provider Excel import context, stable loading areas, and existing-offer Add behavior were updated. Central catalog image management could not be completed safely because the deployed/verified database surface has no Admin product-image update RPC and the central `products` table only grants authenticated reads.

## Requirements implemented

### Product cards

- Product cards now emphasize catalog information only.
- Added clearly labeled English name, Arabic name, Strength, Uses, and Category sections.
- Removed prices, discounts, stock, availability, and provider information from Admin product cards.
- Added the shared product image placeholder component.

### Product details navigation

- Admin product selection now opens `admin-product-detail` for the central catalog product.
- Added `AdminProductDetailLayout` for catalog-only product information.
- It no longer substitutes Provider Details for product selection.

### Stable refresh/loading

- Admin Product Overview no longer uses a full-screen loading return; loading is displayed in the content area while the header/search/filter area remains mounted.
- Provider Details now keeps its header visible while provider data reloads.
- Offers Management keeps header controls and uses content pagination/loading behavior.

### Excel import provider context

- Provider Details now opens the existing Excel import screen through `onImportOffers`.
- The selected provider is passed as `initialProviderId` and the provider dropdown is disabled in that context.
- Navigation returns to Provider Details after back/success, while Offers Management remains an entry point as well.

### Offer details

- Added `AdminOfferDetailLayout`.
- It displays central product information separately from offer information.
- It displays consumer price, discount, pharmacist price, stock/unlimited status, availability, and central product image.
- It provides navigation to the associated Provider Details screen.
- Offer cards in Offers Management and Provider Details open Offer Details, not Provider Details directly.

### Default product images

- Added a shared `ProductImage` component.
- Valid HTTP(S) images are displayed.
- Missing, invalid, or failed images render a consistent cube placeholder without broken-image indicators.

### Excel existing-offer behavior

- Existing provider offers are previewed as existing offers that will be updated in Add mode, not skipped.
- Add submits the imported values through the existing upsert RPC.
- Duplicate Excel/ resolved-product rows remain explicit Use/Skip decisions.
- Create continues to use replace semantics.
- Existing-provider-offer resolution no longer requires a manual Use/Skip action.

## Files created

- `MedSupply/src/app/components/product_image/index.tsx`
- `MedSupply/src/app/layouts/admin_product_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_product_detail_layout/styles.ts`
- `MedSupply/src/app/layouts/admin_offer_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offer_detail_layout/styles.ts`
- `MedSupply/reports/step-3-admin-ui-product-offer-improvements-report.md`

## Files modified

- `MedSupply/src/app/index.tsx`
- `MedSupply/src/app/layouts/admin_offer_excel_import_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/styles.ts`
- `MedSupply/src/app/layouts/admin_product_overview_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_product_overview_layout/styles.ts`
- `MedSupply/src/app/layouts/provider_details_layout/index.tsx`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/utils/offer_excel.ts`

No change was made to `MedSupply/src/app/i18n.ts` as required by project instructions.

## Database and Storage changes

No migrations or Supabase SQL changes were applied.

A `products.image_url` column and Storage foundation were already present in the migration/deployed-workspace evidence. However, central catalog image management was not implemented because no verified Admin product-image update RPC exists and `products` RLS currently provides only authenticated select access with mutation triggers designed to reject direct writes.

This is a specific blocker rather than a silent workaround:

- There is no existing verified central-product update RPC.
- Direct `products.update()` calls would not be an authorization-safe or architecture-preserving implementation.
- Offer rows must not receive duplicated image fields or image data.

## Validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.
- Product and offer detail layouts, provider navigation callbacks, product overview, and offer management compile successfully.
- Source review confirmed the Add preview now recognizes existing offers as update targets rather than conflicts.
- No database migration or live database write was executed.
- No device/navigation runtime test was performed.

## Localization audit

Missing keys discovered or remaining untranslated:

- The existing Excel import layout references Excel-specific keys that are not present in the current `i18n.ts`, including template/download/choose/discard/row/preview keys.
- New English/Arabic labels were introduced directly in the new detail and import UI flows.
- Existing project instructions prohibit modifying `i18n.ts`; therefore no keys were added in code.

New UI text requiring translation keys:

| Key | English | Arabic |
|---|---|---|
| `englishProductName` | English name | الاسم بالإنجليزية |
| `arabicProductName` | Arabic name | الاسم بالعربية |
| `usesLabel` | Uses | الاستخدامات |
| `importFromExcel` | Import from Excel | استيراد من Excel |
| `productDetailsTitle` | Product Details | تفاصيل المنتج |
| `offerDetailsTitle` | Offer Details | تفاصيل العرض |
| `productInformation` | Product information | معلومات المنتج |
| `offerInformation` | Offer information | معلومات العرض |
| `associatedProvider` | Associated provider | المورّد المرتبط |
| `openProviderDetails` | Open provider details | فتح تفاصيل المورّد |
| `unlimitedStock` | Unlimited | غير محدود |

Existing missing Excel keys that require manual addition include:

- `excelOfferImport`
- `excelDownloadTemplate`
- `excelChooseFile`
- `excelDiscardFile`
- `excelFileLabel`
- `excelTotal`
- `excelValid`
- `excelInvalid`
- `excelRow`
- `excelConsumerPrice`
- `excelDiscount`
- `excelStock`
- `excelUnlimited`
- `excelExistingOffer`
- `excelNewOffer`
- `excelNoPreviewRows`
- `excelNoFileSelected`
- `excelInvalidFormat`

## Remaining limitations

- Central catalog product image add/replace/manage functionality is blocked by missing verified Admin product update authorization/RPC contracts.
- Live Supabase image reflection and live navigation behavior were not runtime-verified.
- Not every application layout was refactored to a shared stable-header/loading pattern; the directly affected Admin Product Overview and Provider Details loading paths were corrected.
- Translation keys require manual addition to `i18n.ts` because project instructions prohibit agent modifications to that file.
