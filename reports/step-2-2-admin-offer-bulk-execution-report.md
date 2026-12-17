# Admin Offer Bulk Import — Step 2.2 Bulk Execution

## Status

Implemented the complete preview-to-submission flow using the existing `Database` abstraction and deployed bulk RPC foundation. Create uses `bulkReplaceProviderOffers`; Add uses `bulkUpsertProviderOffers`. No migrations or database schema changes were made.

## Files changed

- `MedSupply/src/app/layouts/admin_offer_excel_import_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offer_excel_import_layout/styles.ts`
- `MedSupply/src/app/layouts/admin_offers_management_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/styles.ts`
- `MedSupply/src/app/index.tsx`
- `MedSupply/reports/step-2-2-admin-offer-bulk-execution-report.md`

No changes were made to `MedSupply/src/app/i18n.ts`.

## Execution integration

The actual RPC contracts were verified from the existing implementation:

- `bulk_upsert_provider_offers(p_provider_id uuid, p_offers jsonb)`
- `bulk_replace_provider_offers(p_provider_id uuid, p_offers jsonb)`

The app uses:

- `iocContainer.getDatabase().bulkUpsertProviderOffers(providerId, offers)`
- `iocContainer.getDatabase().bulkReplaceProviderOffers(providerId, offers)`

The RPC payload uses:

- `product_id`
- `consumer_price`
- `discount_percentage`
- `stock_quantity`

## Submission rules

- Only preview rows with `valid === true`, a resolved `productId`, and no `skipped` resolution are submitted.
- The selected provider ID is passed unchanged with the payload.
- Duplicate product IDs are checked a second time before RPC submission.
- Create presents a native destructive confirmation warning that it replaces existing offers for the selected provider.
- Add invokes the upsert RPC and preserves offers not included in the uploaded file.
- Both RPCs perform complete JSON and duplicate validation before mutations and execute atomically as deployed database functions.

## State handling

- Submission loading disables the submit action and displays an importing state.
- RPC success displays inserted/updated totals and Create-specific deleted/retained totals.
- A View Updated Offers action increments the offers refresh version and returns to Offers Management.
- RPC failure retains the provider, file, preview, selections, and offers for correction or retry.
- Switching provider, operation, file, or resolution clears stale success state.

## Stock semantics

- Empty stock remains `null` and is submitted as the JSON `null` unlimited-stock value.
- Zero remains `0` and is submitted as out of stock.
- Positive integers remain finite stock values.
- Invalid negative, decimal, and non-numeric stock values remain blocked by preview validation.

## Refresh behavior

A successful import increments `adminOffersRefreshVersion`. Offers Management resets pagination and reruns the offer query when this external refresh version changes.

## Validation performed

- `./node_modules/.bin/tsc --noEmit` completed with no output, indicating success.
- A temporary Step 2.2 test passed for:
  - Existing-offer explicit resolution
  - Zero-stock handling
  - Skipped-row exclusion
  - Submit-ready row filtering
  - Duplicate product-ID prevention
  - Presence of both RPC abstraction contracts
- A source scan found no direct `.rpc()`, `.insert()`, `.upsert()`, `.update()`, or `.delete()` calls in the Excel preview layout.
- No live Supabase execution was performed.

## Remaining limitations

- Success and failure were validated through implementation and unit-style contract tests, not against the live deployed database.
- Native device file selection was not runtime-tested.
- No database migration or schema change was applied.

## Translation keys

No `i18n.ts` changes were made. The following new UI text was introduced by Step 2.2 and requires manually added English/Arabic keys:

| Key | English | Arabic |
|---|---|---|
| `bulkImportExecuting` | Importing... | جارٍ الاستيراد... |
| `bulkImportCreateSubmit` | Confirm and replace offers | تأكيد واستبدال العروض |
| `bulkImportAddSubmit` | Execute Add import | تنفيذ استيراد الإضافة |
| `bulkImportReplaceConfirmTitle` | Confirm replacement | تأكيد استبدال العروض |
| `bulkImportReplaceConfirmMessage` | Create will replace existing offers for the selected provider. Continue? | سيؤدي الإنشاء إلى استبدال العروض الموجودة للمورّد المحدد. هل تريد المتابعة؟ |
| `bulkImportReplaceConfirmAction` | Replace offers | استبدال العروض |
| `bulkImportSuccessTitle` | Import completed successfully | تم الاستيراد بنجاح |
| `bulkImportViewUpdatedOffers` | View updated offers | عرض العروض المحدثة |
| `bulkImportNoValidatedRows` | No validated, resolved, non-skipped rows are ready to submit. | لا توجد صفوف صالحة ومعتمدة للاستيراد. |
| `bulkImportFailure` | Unable to execute the bulk import. | تعذر تنفيذ الاستيراد بالجملة. |
