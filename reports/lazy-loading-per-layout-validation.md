# Step 3.6.2 — Complete Admin Cache Coverage and Lifecycle Refresh

## Completed Layout Coverage

| Layout | Cache key / parameters | Cached data | Behavior |
|---|---|---|---|
| Admin Dashboard | `admin:dashboard` | Counts and pending preview | Account-scoped, stale/invalidation refreshes only this layout. |
| Provider Management | `admin:providers:query/type/status/limit` | Provider list | Independent search, provider-type, and status entries. |
| Provider Details | `admin:provider-detail:<id>:language` | Provider and associated offers | Entity-scoped restore and refresh. |
| Pharmacist Management | `admin:pharmacists:query/status/offset/size` | Pharmacist 25-row pages | Independent search/status/page entries. |
| Pharmacist Details | `admin:pharmacist-detail:<id>:language` | Pharmacist profile | Profile cache plus on-demand signed image URLs. |
| Product Overview | `admin:products:query/category/provider/stock/availability/sort/size` | Accumulated product page and filter metadata | Independent combinations and active-page refresh. |
| Product Details | `admin:product-detail:<id>:language` | Catalog product record | Entity-scoped restore. |
| Offers Management | `admin:offers:query/provider/stock/availability/sort/size` | Accumulated offers page and broad-search state | Independent combinations and active-page refresh. |
| Offer Details | `admin:offer-detail:<provider>:<product>:language` | Offer details | Entity-scoped restore. |
| Orders Management | `admin:orders:statuses/start/end/query/size` | Accumulated order rows and grouped item data | Independent status/date/search/page combinations. |
| Order Details | `admin:order-detail:<id>:language` | Order snapshot | Entity-scoped restore and retry. |

## Persistent and Account Lifecycle

- AsyncStorage persists entries; memory provides immediate restoration.
- Every entry is scoped to `<role>:<id>`.
- Logout clears the current account's cache scope.
- Cache keys include only relevant search, filters, sort, entity ID, offset/page size, and language where presented data differs.
- Stale and invalidated entries display cached data before revalidation.
- In-flight request deduplication and stale mount protection remain in `layout_cache.ts`.

## Mutation-to-Cache Mapping

| Mutation | Invalidated prefixes |
|---|---|
| Provider status/save | `admin:provider-detail:*`, `admin:providers:*` |
| Offer create/import/update | `admin:offers:*`, `admin:offer-detail:*`, `admin:provider-detail:*`, `admin:products:*` |
| Order approve/reject/complete | `admin:orders:*`, `admin:dashboard:*` |
| Pharmacist status/reactivate | `admin:pharmacists:*`, plus active Pharmacist Detail refresh |

Invalidations are account-scoped and do not immediately load another layout.

## Active-Layout Lifecycle

- `AppStateProvider` listens for React Native foreground transitions.
- On foreground, it calls only the cache callback registered for the current `activeLayout` and current account scope.
- Registered layouts revalidate only if their cache is missing or stale/invalidated.
- No startup loop, global layout refresh registry, or all-layout prefetch was introduced.

## Connectivity

- `@react-native-community/netinfo` monitoring was added in `AppStateProvider`.
- Lifecycle refs track the current active layout and `<role>:<id>` account scope, preventing stale event closures from using a previous layout or account.
- Foreground transitions and offline-to-online transitions both call the centralized active-layout revalidation function.
- The function resolves callbacks only for the exact active layout ID and current account scope.
- Each callback refreshes only if its own cache entry is missing, expired, or invalidated.
- Cached data remains in state during revalidation and a failed refresh leaves it available.
- Duplicate network events are suppressed by detecting only an offline-to-online state transition.
- Foreground and connectivity events may overlap; the existing in-flight request map deduplicates them to the same cache key.
- Successful refreshes update the cache timestamp and invalidation metadata, so subsequent callbacks do not repeat unnecessarily.
- Layout callback registration is removed on unmount and exact scope/layout keys prevent stale callbacks from another account or layout.

## Remaining Layouts / Exclusions

- Form layouts remain intentionally excluded because they contain static form state and action setup rather than persistent list/detail data.
- Legacy store/manufacturer management/detail/forms remain excluded because they are not mounted by the current unified `AdminApp`; they are only legacy/routed code paths.
- Signed registration image URLs are intentionally not persisted; only pharmacist profile data is cached. Fresh signed URLs are requested when the detail opens.
- Live offline switching and runtime Supabase behavior were not executed or verified.

## Validation

- `./node_modules/.bin/tsc --noEmit` passed with no output/errors.
- Static code inspection confirms persistent cache hooks across all currently routed data-driven Admin list/detail layouts.
- `@react-native-community/netinfo` is present in `package.json` and `package-lock.json`.
- `tsc --noEmit` passed with no reported errors.
- Static inspection confirms connectivity restoration can trigger only the active layout callback for the current account scope.
- No runtime network toggle test was performed.
- No startup prefetch or global layout refresh was added.

## Files Changed

- `MedSupply/src/app/state/layout_cache.ts`
- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/src/app/state/auth_state.tsx`
- `MedSupply/src/app/index.tsx`
- `MedSupply/src/app/layouts/admin_layout/index.tsx`
- `MedSupply/src/app/layouts/provider_management_layout/index.tsx`
- `MedSupply/src/app/layouts/provider_details_layout/index.tsx`
- `MedSupply/src/app/layouts/pharmacist_management_layout/index.tsx`
- `MedSupply/src/app/layouts/pharmacist_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offer_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_product_overview_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_product_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_orders_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_order_detail_layout/index.tsx`
