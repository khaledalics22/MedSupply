# Pharmacist Cart Composite Offer Identity Report

## Objective and scope

Updated the Pharmacist cart to identify entries by `(providerId, productId)` and route add, quantity, removal, refresh, reorder, and checkout through exact provider/product offers. Step 1 request-key order creation remains in place.

## Files changed

- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/cart_layout/index.tsx`
- `MedSupply/src/app/layouts/best_prices_layout/index.tsx`
- `MedSupply/src/app/layouts/search_layout/index.tsx`
- `MedSupply/src/app/layouts/search_layout/unified_search.tsx`
- `MedSupply/src/app/layouts/specialty_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/beauty_products_layout/index.tsx`
- `MedSupply/src/app/layouts/store_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/factory_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/favorites_layout/index.tsx`
- `MedSupply/src/app/layouts/product_detail_layout/index.tsx`

## Cart identity changes

- Cart operations now accept `providerId` and `productId` separately.
- A provider/product pair is the entry key.
- The same pair increments one existing quantity.
- The same central product from different providers creates separate cart entries.
- Quantity updates and removals match both `sellerId` and `productId`.
- Cart grouping remains provider-based for display, while logical uniqueness is composite.

## Affected callers

Updated callers include:

- Best Prices
- Unified Search Offers/Catalog/Alternatives
- Legacy Search
- Specialities
- Cosmetics
- Store Detail
- Manufacturer Detail
- Favorites
- Product Details
- Cart layout controls

Every offer-backed cart control passes the offer provider ID and central product ID explicitly.

## Obsolete database lookup replacement

- Exact provider/product offer lookup now uses `list_eligible_offers` and filters rows by `provider_id` and `product_id`.
- Store and Manufacturer provider reads now use unified `providers` plus existing eligibility behavior.
- `getProductById()` no longer uses `provider_products`; it searches eligible offer rows for the product and provider-compatible result.
- Store/Manufacturer product reads now use eligible offer data instead of `provider_products`.
- Remaining `provider_products` references are confined to legacy Admin offer/product mutation methods and legacy browsing helpers outside the implemented Pharmacist cart path.

No database migration or RPC schema change was made.

## Offer lookup and validation

- `getOfferByProviderProduct()` calls `list_eligible_offers` in 200-row pages until the exact provider/product pair is found or the eligible result set ends.
- Add-to-cart verifies availability, stock, quantity, provider status, and exact offer identity.
- Quantity updates re-read the exact pair and enforce that pair's stock independently.
- Cart refresh re-reads every entry by `(sellerId, productId)` and detects price, discount, stock, availability, and provider issues against that exact offer.
- Reorder reuses each historical line's `sellerId` and `productId` to resolve current eligible offers; the original snapshot is not used as current purchasable pricing.

## Checkout integration

Checkout submission continues to send cart `sellerId` and `productId` with quantity through Step 1's `create_order` contract. Request-key reuse/reset behavior was preserved.

## Persistence compatibility

- The application does not persist the in-memory cart to AsyncStorage.
- Therefore no old stored cart migration is required in the current implementation.
- Cart entries created before this change have a React session lifetime only and are rebuilt with provider identity where the app caller supplies it.

## Validation

- `./node_modules/.bin/tsc --noEmit`: passed.
- VS Code diagnostics: no errors in modified cart, layout, and data files.
- No SQL migration, RLS policy, or database object was modified or deployed.
- No live Supabase or runtime cart test was performed.

## Remaining limitations

- Exact offer lookup uses existing `list_eligible_offers` paging and is not a dedicated provider/product RPC.
- Some legacy Favorites/Product Detail flows derive a single offer result for central products rather than exposing every provider offer; broader provider-offer-specific detail remains a separate follow-up.
- The cart is not persisted across app restarts or auth sessions.
