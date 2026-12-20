# Step 3.7.5 — Complete Shared Realtime and Pharmacist Offer Invalidation

## Implemented

- Completed the shared account-scoped Realtime subscription for Admin and Pharmacist users.
- The Admin channel subscribes to recipient changes, profile changes, order changes, and product-offer changes.
- The Pharmacist channel subscribes only to its recipient rows, own profile, and own orders.
- Pharmacists do not subscribe directly to `product_offers`, preserving the existing RLS limitation.
- Pharmacist offer changes are delivered through recipient-scoped notifications created by a database trigger from `product_offers` changes.
- Added shared offer/order invalidation revisions to AppState and relevant Pharmacist offer screens.
- Completed the unread-count RPC integration and added the source migration preflight.

## Pharmacist offer invalidation

A new source migration was prepared:

- `MedSupply/supabase/migrations/202612210002_pharmacist_offer_realtime_invalidation.sql`

It adds an AFTER INSERT/UPDATE/DELETE trigger on `product_offers` that:

- Notifies only approved Pharmacists whose `area_id` is covered by the affected provider.
- Reuses `medsupply_provider_covers_area(provider_id, area_id)` for exact area, city-wide, and governorate-wide coverage.
- Calls `medsupply_create_notification` with an explicit recipient-ID array and the `pharmacist` audience role.
- Uses event key `offer_invalidation` and a random transition key for unique recipient notification rows.
- Exposes only provider ID, product ID, change type, stock quantity, and availability in the payload.
- Preserves the existing `product_offers` RLS with no broad Pharmacist SELECT policy.
- Supports insert, price/discount changes, stock/availability changes, transitions to zero/unavailable, and delete.
- Allows the app to re-fetch `search_eligible_offers` as the authoritative eligibility source.

## Realtime lifecycle

- One shared channel is created per `role:account_id` in `SupabaseProviderDatabase`.
- Account/role changes and logout clean up the existing channel through AppStateProvider.
- Recipient events refresh notifications and the unread RPC.
- Related events invalidate only relevant cache prefixes and revalidate the active layout.
- Pharmacist offer invalidation increments an offer revision consumed by offer/search layouts.
- Pharmacist order changes refresh the shared own-orders state and increment an order revision.
- Foreground and reconnect refresh notifications, unread count, and active layout cache.
- Stable recipient/notification IDs and existing request-generation guards prevent duplicate state corruption.

## Unread count

The source migration remains:

- `MedSupply/supabase/migrations/202612210002_pharmacist_offer_realtime_invalidation.sql`

The unread migration was reviewed and corrected:

- `MedSupply/supabase/migrations/202612210001_count_unread_notifications.sql`
- It has a preflight for the notification recipient/event foundation.
- It uses `auth.uid()` and counts complete-history unread recipient rows.
- It rejects unauthenticated calls.
- It is `SECURITY DEFINER`, fixed `search_path = ''`, and only grants `authenticated` execution.

## Migration deployment order

1. Apply `202612210001_count_unread_notifications.sql`.
2. Apply `202612210002_pharmacist_offer_realtime_invalidation.sql`.

Both remain unapplied.

## SQL/static verification

- Reviewed migration object dependencies, role/caller authorization, coverage helper usage, trigger control flow, revoke/grant statements, and function signatures.
- Static SQL execution was not possible or performed.

## TypeScript validation

- `./node_modules/.bin/tsc --noEmit` completed successfully with no output.

## Tests

- No existing test framework was identified, and no test framework was introduced.

## New translation keys

No i18n.ts edits were made. A new presentation key is used for Pharmacist offer invalidation:

| Key | English | Arabic |
|---|---|---|
| notificationOfferChangedTitle | Offer changed | تم تغيير العرض |
| notificationOfferChangedMessage | An offer relevant to your delivery area has changed. | تغيّر عرض مرتبط بمنطقة التوصيل الخاصة بك. |

## Files changed

- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/src/app/utils/notification_presentation.ts`
- `MedSupply/src/app/layouts/search_layout/unified_search.tsx`
- `MedSupply/src/app/layouts/best_prices_layout/index.tsx`
- `MedSupply/src/app/layouts/stores_layout/index.tsx`
- `MedSupply/src/app/layouts/manufacturers_layout/index.tsx`
- `MedSupply/src/app/layouts/specialty_detail_layout/index.tsx`
- `MedSupply/src/app/layouts/beauty_products_layout/index.tsx`
- `MedSupply/supabase/migrations/202612210001_count_unread_notifications.sql`
- `MedSupply/supabase/migrations/202612210002_pharmacist_offer_realtime_invalidation.sql`
- `MedSupply/reports/step-3-7-5-complete-realtime-and-offer-invalidation.md`

## Restrictions confirmed

- No remote Supabase connection or remote database inspection occurred.
- No migration was applied.
- No `database_schema.json` update occurred.
- No Expo, Docker, EAS, or application service was started.
- No i18n.ts edit or push-outbox client access was added.
