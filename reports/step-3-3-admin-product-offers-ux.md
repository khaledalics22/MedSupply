# Step 3.3 - Admin Product Offers UX with Shared Offer Components

## Shared Components

- Added `src/app/components/offer_presentation/index.tsx` for shared offer names, provider presentation, product fields, pricing, stock formatting, and detail fields.
- Added `src/app/components/offer_card/index.tsx` and its styles for a role-neutral offer card that can later accept Pharmacist actions.
- Shared stock formatting maps `null` to Unlimited, `0` to Out of stock, and positive quantities to the actual quantity.

## Admin Changes

- Updated Admin Offers Management to render offers through `OfferCard`.
- The entire card opens Admin Offer Details using the existing `(providerId, productId)` pair.
- Preserved the separate provider-name navigation action for provider details.
- Updated Admin Offer Details to load through `iocContainer.getDatabase()` and render all requested fields with shared presentation components.

## Field Coverage

Card and details both present:

- English and Arabic product names.
- Strength.
- Provider name and provider type.
- Category and uses.
- Pharmacist price and consumer price.
- Discount percentage.
- Stock quantity and availability.

Card selection passes both IDs to the existing `offer-detail` screen. It does not navigate to Provider Details; provider text remains a separate navigation action.

## Data Integration

- Reused `searchAdminProviderOffersAsync` / `search_admin_provider_offers` for list cards.
- Added `getAdminOfferByProviderProductAsync` to the database abstraction and IoC wrapper.
- Implemented the Supabase database-provider lookup through `search_admin_provider_offers`, filtered locally by the `(provider_id, product_id)` pair.
- No SQL migration or remote database operation was added.

## Validation

- Ran `./node_modules/.bin/tsc --noEmit`.
- Result: passed with no output/errors.
- Expo and Docker were not started.

## Translation Keys

No `i18n.ts` changes were made. Existing keys cover Strength, Uses, Category, provider name/type, prices, discount, stock, availability, Store, Manufacturer, and currency.

Missing for complete reuse of the current hardcoded detail labels:

- English name: English / `الاسم بالإنجليزية`
- Arabic name: Arabic / `الاسم بالعربية`
- Provider: `Provider` / `المورّد`
- Provider type: `Type` / `النوع`
- Product information: `Product information` / `معلومات المنتج`
- Offer information: `Offer information` / `معلومات العرض`
- Associated provider: `Associated provider` / `المورّد المرتبط`
- Open provider details: `Open provider details` / `فتح تفاصيل المورّد`

## Limitations

- The detail lookup paginates the provider-filtered Admin offer RPC in 100-row pages until it finds the exact pair.
- Product detail `imageUrl` remains available only through the existing returned field.
- Pharmacist UI and Add to Cart were not implemented.

## Step 3.3.1 — Exact-Pair Lookup Correction

- Replaced the paginated `getAdminOfferByProviderProduct` implementation with one exact `product_offers` query using both `.eq('provider_id', providerId)` and `.eq('product_id', productId)`.
- The query retrieves the associated `providers` and `products` rows in the same database request using nested PostgREST selection.
- No catalog or offer pagination remains in the Admin Offer Details lookup.
- Inspected `getOfferByProviderProduct`; it is a `list_eligible_offers`-based Pharmacist-era `Product` mapping and does not expose all Admin detail fields such as Arabic name, uses, category, and image consistently, so it was not reused.
- Supabase/database access remains inside `SupabaseProviderDatabase`; the UI continues to call `iocContainer.getDatabase()`.
- TypeScript validation after the correction: `./node_modules/.bin/tsc --noEmit` passed with no output.
