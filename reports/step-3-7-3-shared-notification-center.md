# Step 3.7.3 — Shared Notification Center

## Status

The shared in-app Notification Center and role-aware integration were implemented. The migration remains unapplied by this step; the database snapshot was updated offline from the applied migration sources.

## Shared Notification Center

- Replaced mock notification seed data with database-backed notification records.
- The existing notification layout is used by both Admin and Pharmacist users.
- Added loading, retry, empty, unread styling, pull-refresh, and database-side pagination.
- Mark-as-read calls the shared `mark_notification_read` database abstraction contract.
- Pagination uses 25-record pages and prevents duplicate in-flight loads with account-scoped state.

## Admin and Pharmacist integration

- Pharmacist Home retains its notification entry point and opens the shared center.
- Admin dashboard has a notification entry button/badge and opens the same shared layout.
- The notification layout resolves role-specific presentation through `notification_presentation.ts`.
- Navigation is supplied outside the notification data model; Admin can route to pharmacist, order, or offer destinations and Pharmacist can route order notifications to the orders workflow.

## Database abstraction and cache

- Shared `NotificationRecord`, `NotificationPage`, `NotificationRole`, and `PushPlatform` contracts are in `data_types.ts`.
- Database abstraction and IoC container expose shared list/mark-read operations.
- Supabase adapter uses `list_notifications` and `mark_notification_read` through the database abstraction, not UI direct calls.
- Notification data is cached through `readLayoutCache` and `writeLayoutCache` under account-role scope.
- Read-state updates update the local list and refresh the account notification cache.

## Unread count limitation

The deployed `list_notifications` contract returns paginated records but no efficient global unread-count field or dedicated count RPC. The current badge counts unread records among notifications loaded in the in-app list. This is consistent with the loaded list and mark-read operations, but it is not guaranteed to equal the unread total across the complete history.

Smallest database-side addition: add `count_unread_notifications()` as a security-definer RPC returning `bigint`, authenticated only, and filtering `admin_notification_recipients.recipient_id = auth.uid()`. This should be reported and approved before SQL implementation.

## Localization keys

The following keys are new and must be added manually to `i18n.ts`:

| Key | English | Arabic |
|---|---|---|
| notificationPharmacistPendingTitle | Pending pharmacist | صيدلي في انتظار الموافقة |
| notificationPharmacistPendingMessage | A pharmacist registration is waiting for approval. | تسجيل صيدلي بانتظار الموافقة. |
| notificationOrderPendingTitle | New pending order | طلب جديد معلق |
| notificationOrderPendingMessage | A pharmacist submitted a new order. | أرسل صيدلي طلبًا جديدًا. |
| notificationOfferLowStockTitle | Low stock | مخزون منخفض |
| notificationOfferLowStockMessage | An offer has entered the low-stock range. | دخل عرض في نطاق المخزون المنخفض. |
| notificationOfferOutOfStockTitle | Out of stock | نفد المخزون |
| notificationOfferOutOfStockMessage | An offer is now out of stock. | نفد مخزون عرض الآن. |
| notificationOrderConfirmedTitle | Order confirmed | تم تأكيد الطلب |
| notificationOrderConfirmedMessage | Your order has been confirmed. | تم تأكيد طلبك. |
| notificationOrderRejectedTitle | Order rejected | تم رفض الطلب |
| notificationOrderRejectedMessage | Your order has been rejected. | تم رفض طلبك. |
| notificationOrderCompletedTitle | Order completed | تم إكمال الطلب |
| notificationOrderCompletedMessage | Your order has been completed. | تم إكمال طلبك. |
| notificationGenericMessage | Open notification | فتح الإشعار |

## Tests

No test framework or existing test files are configured in this workspace. No test files were added. The implementation includes pure role/event presentation mapping and database pagination/mark-read contracts for focused future tests.

## TypeScript validation

`./node_modules/.bin/tsc --noEmit` completed successfully with no output.

## Files changed

- `MedSupply/src/app/utils/notification_presentation.ts`
- `MedSupply/src/app/layouts/notifications_layout/index.tsx`
- `MedSupply/src/app/layouts/notifications_layout/styles.ts`
- `MedSupply/src/app/state/app_state.tsx`
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/layouts/admin_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_layout/styles.ts`
- `MedSupply/src/app/index.tsx`
- `MedSupply/database_schema.json`
- `MedSupply/reports/step-3-7-3-shared-notification-center.md`

## Database snapshot

`MedSupply/database_schema.json` was updated offline to include Step 3.7.2 altered columns, constraints, event-key index, compatibility views, generic and Admin compatibility RPC records, RLS policies, and privilege records. JSON syntax was validated successfully.

## Restrictions confirmed

- No Realtime subscription or OS push implementation was added.
- No push outbox access was added to UI or client adapters.
- No SQL migration was applied.
- No remote Supabase connection or database operation occurred.
- No Expo or Docker process was started.
- `i18n.ts` was not modified.
