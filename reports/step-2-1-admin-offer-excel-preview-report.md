# Admin Offer Bulk Import — Step 2.1 Excel Preview: Direct Corrections

## Status

Step 2.1 has been completed as a preview-only implementation. The upload flow now uses central-catalog Product Name and Strength fields, supports exact and candidate matching, requires explicit manual resolution for ambiguity, detects duplicate and existing-offer conflicts, and prepares Create and Add semantics without executing any database write or bulk RPC.

## Files changed

- `MedSupply/src/app/utils/offer_excel.ts`
- `MedSupply/src/app/layouts/admin_offer_excel_import_layout/index.tsx`
- `MedSupply/src/app/layouts/admin_offer_excel_import_layout/styles.ts`
- This report.

No database objects, migrations, dependencies, or `MedSupply/src/app/i18n.ts` entries were changed.

## Excel template

The generated worksheet contains:

1. Product Name
2. Strength
3. Consumer Price
4. Discount Percentage
5. Stock Quantity

The template does not contain a fake catalog UUID or invented product data. It uses the deployed `products.name` and `products.strength` fields.

## Matching behavior

- Exact matching uses normalized Product Name plus normalized Strength.
- If one exact match exists, it is resolved automatically.
- If multiple exact matches exist, the row remains ambiguous and requires manual candidate selection.
- If no exact match exists, normalized name candidates are displayed for manual selection.
- Unknown products remain unmatched and cannot become importable.
- A candidate is never chosen silently.

## Duplicate and conflict handling

- Duplicate normalized Product Name + Strength rows in the uploaded file are detected.
- Multiple rows resolving to the same catalog product are detected.
- Existing `product_offers` conflicts for the selected provider are detected.
- Use/Skip resolution is explicit. A duplicate row cannot be silently retained or discarded.
- Skipped rows remain visible in the preview and are excluded from the valid import set.

## Preview semantics

The preview distinguishes:

- Total and valid/invalid rows
- New offers
- Existing offers
- Unmatched products
- Ambiguous matches
- Duplicate rows
- Skipped rows

Create semantics represent replacement of the selected provider's existing offers. Add semantics represent upsert behavior without replacing the provider's entire offer set. Neither operation executes in this preview stage.

## Stock semantics

- Empty Stock Quantity: `NULL` / unlimited
- `0`: out of stock
- Positive integer: finite stock
- Negative integer: invalid
- Decimal stock: invalid
- Non-numeric stock: invalid

## Validation performed

- `./node_modules/.bin/tsc --noEmit` was run.
- Targeted diagnostics for the utility and Excel preview layout reported no errors.
- The workspace TypeScript run still reports unrelated existing i18n-key typing diagnostics in other application layouts; no Excel utility or preview-layout diagnostics remain.
- The Excel utility test pass verified:
  - Template headers
  - Empty stock as `NULL`
  - Zero stock as `0`
  - Positive stock unchanged
  - Negative and decimal stock invalid
  - Exact ambiguity
  - Manual exact-candidate resolution
  - Candidate matching
  - Unmatched products
  - Duplicate resolved-product detection
  - Existing-offer conflict resolution
  - Skip resolution
  - Create replace semantics versus Add upsert semantics
- A source scan found no `.rpc()`, insert, upsert, update, or delete calls in the preview layout.

## Remaining limitations

- Native template saving remains a document/cache-file operation rather than a sharing action.
- No device file-picker runtime test was performed.
- No database write or live Supabase verification was performed.

## Translation status

No translation entries or `i18n.ts` modifications were made. New UI labels introduced in this direct correction use the layout's existing localized branches or existing localization keys where available. No additional translation keys were required.
