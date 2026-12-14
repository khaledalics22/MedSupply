# Admin Offer Management — Excel Bulk Import and Update Investigation

## Scope and status

Read-only investigation. No application source, migrations, database objects, dependencies, or UI were changed.

## Executive findings

1. The existing offer architecture is provider/product-centric and uses `product_offers(provider_id, product_id)` as the central offer key.
2. A provider, Store or Manufacturer, is already selected in existing provider and offer screens.
3. Existing `create_offer` and offer-management RPCs are single-row operations and are not sufficient for an atomic bulk Create or Add workflow.
4. Create/replace can be implemented as one database transaction, but referenced offers cannot be physically deleted because `order_items` references `product_offers` with `ON DELETE RESTRICT`.
5. The deployed/source snapshot currently represents stock as `integer NOT NULL DEFAULT 0` with a non-negative check. It does not represent limitless stock as `NULL`. Zero is not treated as limitless by existing order/RPC logic. This is a required database change if the requested Excel semantics are adopted.
6. Existing app offer creation is a legacy single-offer form; there is no existing bulk import layout or Excel parser.
7. No `.xlsx` parser or Expo document picker is currently installed.
8. Deterministic normalization and fuzzy ranking are sufficient for this workflow. AI is not required.

## Database architecture findings

### Central products

Source and snapshot evidence:

- `public.products` is the central catalog.
- The migration source defines identity by canonical `name`, `strength`, and `package_size`.
- Existing catalog fields include `name`, `arabic_name`, `strength`, `package_size`, `dosage`, `description`, `uses`, `barcode`, and `source_*` fields.
- Product uniqueness is based on canonical name/strength/package size in migration source.
- Live deployed uniqueness and nullable strength/package-size behavior are not source-verified here.

The available `database_schema.json` snapshot differs from migration source in at least one visible detail: it lists `products.strength` and `products.package_size` as nullable, while the migration source declares stronger constraints. Live deployed behavior was not verified.

### Product offers

Source/snapshot evidence:

- `public.product_offers` has composite primary key `(provider_id, product_id)`.
- Offer fields are `consumer_price`, `discount_percentage`, generated `pharmacist_price`, `stock_quantity`, `is_available`, timestamps.
- The migration source has `stock_quantity integer NOT NULL DEFAULT 0` and `stock_quantity >= 0`.
- `is_available` is not an Excel input; it must be derived from the stock rule and provider status.
- The provider lifecycle trigger makes available offers unavailable when the provider is inactive.
- Provider deletion logic locks and removes unreferenced offers, but retains referenced offers as unavailable.

### Provider schema

- Unified `providers` table represents Stores and Manufacturers using `provider_type`.
- Provider status and `deleted_at` determine lifecycle.
- Provider types and minimum order values are preserved by existing constraints.

### Existing RPCs

Existing offer RPCs:

- `create_offer(p_input jsonb)`
- `update_offer(p_provider_id, p_product_id, p_changes)`
- `set_offer_stock(p_provider_id, p_product_id, p_stock_quantity)`
- `set_offer_availability(p_provider_id, p_product_id, p_is_available)`
- `remove_offer(p_provider_id, p_product_id)`

These are single-row RPCs and are not enough for a single atomic bulk transaction.

The existing offer update RPC only accepts price and discount changes. It does not update stock or availability. Bulk Add stock/availability therefore needs either:

- a new dedicated bulk RPC, or
- new optional fields in an approved offer update RPC contract.

The existing `remove_offer` behavior is safe for historical snapshots:

- Unreferenced offer: physically deleted.
- Referenced by `order_items`: retained and set unavailable.

## Delete dependencies and historical data

`order_items` has a foreign key to `product_offers(provider_id, product_id)` with `ON DELETE RESTRICT` and snapshot fields for product/provider names and historical prices.

Create/Replace implications:

- Existing offers referenced by orders cannot be physically deleted.
- They must be retained as unavailable for historical referential integrity.
- Unreferenced offers may be physically deleted.
- No order or order-item snapshot can be changed by an offer import.
- Existing order snapshots and offer/price history remain isolated from bulk offer updates.

## Stock and availability findings

The requested Excel interpretation requires `stock_quantity` to represent either:

- `NULL`: limitless stock
- positive integer: finite stock

The current source/snapshot is incompatible:

- `stock_quantity` is `NOT NULL`.
- Default is `0`.
- Check requires `>= 0`.
- Existing pharmacist offer queries only expose `stock_quantity > 0`.
- Existing checkout logic compares finite stock using `stock_quantity < quantity` and cannot correctly implement NULL unlimited semantics.

A database change is required if Excel `0` and missing stock must mean limitless.

Recommended approved database shape:

- Change `stock_quantity` to nullable integer.
- Allow `stock_quantity IS NULL OR stock_quantity >= 0`.
- Define `NULL` as limitless stock.
- Define positive integers as finite stock.
- Export/import derivation should set `is_available = true` for NULL or positive stock.
- Negative or invalid quantities are rejected before database submission.

Dependent database logic must also be updated, because many stock predicates and order functions assume an integer:

- Eligible offer RPCs
- Search/category/store/manufacturer offer RPCs
- `create_order` stock checks and deductions
- Cancellation/rejection stock restoration
- Existing stock RPCs

This is not a client-only mapping. An implementation decision on limitless stock requires approval.

## Proposed database bulk RPC design

Two dedicated RPCs are recommended:

### Add/update RPC

`bulk_upsert_provider_offers(p_provider_id uuid, p_offers jsonb)`

Recommended row shape:

```text
{
  product_id,
  consumer_price,
  discount_percentage,
  stock_quantity,
  is_available
}
```

Behavior:

- Verify authenticated Admin.
- Lock provider and validate provider exists, is active, and is not deleted.
- Validate every row completely before any mutation.
- Verify all product IDs exist in `products`.
- Reject duplicate `(provider_id, product_id)` rows.
- Lock existing offers in `(provider_id, product_id)` order.
- Upsert each row atomically.
- Existing offers absent from the file remain unchanged.
- Existing or new offers with NULL stock or positive stock become available.
- Return counts for inserted, updated, unchanged, and rejected rows.

### Create/replace RPC

`bulk_replace_provider_offers(p_provider_id uuid, p_offers jsonb)`

Behavior:

- Verify authenticated Admin.
- Lock provider and validate provider exists, is active, and is not deleted.
- Validate all rows and products before mutations.
- Lock existing offer rows and order the operation consistently with existing deadlock rules.
- Import all file matches in one transaction.
- For existing rows absent from the file:
  - Set `is_available = false` if referenced by `order_items`.
  - Delete if unreferenced.
- All imported offers start available, subject to provider active status.
- For newly imported and existing retained offers, set imported price, discount, stock, and availability.
- Return counts and no partial state.

Both RPCs should be atomic and should not delete or change order/order-item snapshots.

## Authorization and RLS

Existing source policies:

- `product_offers` direct table writes are not granted to Admin/authenticated users; writes use RPCs.
- Offer RPCs execute `medsupply_require_admin()`.
- Admin-only direct SELECT exists; Pharmacist reads use secure eligibility RPCs.

The bulk RPCs should:

- Call `medsupply_require_admin()` themselves.
- Reject non-Admin, anonymous, and unauthenticated callers.
- Use `SECURITY DEFINER` with `set search_path = ''` if consistent with existing architecture.
- Revoke execute from `public` and `anon`.
- Grant execute to `authenticated` only.
- Lock provider and offers inside the RPC.

## Recommended end-to-end workflow

1. Admin opens Provider Management or Provider Details.
2. Admin selects one Store or Manufacturer.
3. Admin chooses **Bulk Import** and operation **Create** or **Add**.
4. Admin selects a local `.xlsx` file.
5. The app reads and validates required columns and numeric values.
6. The app matches every row against the central `products` catalog.
7. Ambiguous matches are shown with existing product details and cards.
8. Duplicate resolved products are flagged and require explicit resolution.
9. The app shows an import summary:
   - exact matches
   - selected similar matches
   - unresolved rows
   - duplicates
   - create/update row counts
   - referenced and unreferenced offer replacement impact
10. The Admin confirms only if no blocking unresolved or conflicting rows remain.
11. The app calls the appropriate atomic bulk RPC once.
12. The provider offers screen refreshes and displays success or a database error without a false success state.

Create and Add should preserve the selected provider and operation state through the review screens.

## Proposed UI/navigation changes

The smallest existing navigation fit is:

- Add a **Bulk Import** action to Provider Details next to Add Offer.
- Also add the same action to Offers Management toolbar, where provider selection is still required.

New focused layout likely needed:

- Provider selector
- Create/Add selector
- File chooser
- Parsing and matching progress
- Match-review list
- Duplicate-review list
- Final summary and confirmation modal

Provider Details is the preferred entry because it already has the selected provider context and avoids provider re-selection.

Existing conventions to reuse:

- `SearchablePaginatedDropdown`
- `ProductCard`
- Existing modal confirmation pattern
- Existing RTL/English/Arabic layout conventions
- Existing styles for cards, buttons, retry, loading, and feedback

Do not open the bulk workflow in the old single-offer form.

## Excel parsing approach

No current dependency supports `.xlsx` parsing. Required additions need approval:

- Local file selection: `expo-document-picker`
- Excel workbook parser: a lightweight maintained package such as `xlsx`/SheetJS or a smaller parser selected after a focused dependency review

No parser or file-picker dependency is currently installed. Both require explicit dependency approval.

Recommended parsing behavior:

- Accept only `.xlsx`.
- Read the first worksheet unless the UI explicitly allows worksheet selection.
- Header matching should be case-insensitive and whitespace-trimmed.
- Required headers:
  - `Product Name`
  - `Strength`
  - `Consumer Price`
  - `Discount Percentage`
- Optional `Stock Quantity`.
- Reject hidden extra availability columns? The requirement says availability must not be an Excel column. A column named Availability should be treated as invalid rather than ignored.
- Blank rows should be ignored.
- `Discount Percentage` must be numeric 0–100.
- `Consumer Price` must be numeric and >= 0.
- Positive stock must be an integer.
- Negative stock is invalid.
- Missing/blank/zero stock means limitless.
- Invalid text stock is invalid.

## Name and strength matching

Normalization should:

- Unicode NFKC normalize
- Lowercase
- Trim and collapse whitespace
- Replace Arabic/English punctuation variations consistently
- Remove parenthetical packaging noise only if tested safely
- Remove/normalize strength units for strength comparison
- Normalize examples such as `500 mg`, `500mg`, and `500 milligrams` to the same strength token

Exact stage:

1. Filter by normalized strength.
2. Filter by normalized product name.
3. Automatically match only if exactly one central product remains.
4. If one exact match exists, mark exact and require no confirmation.
5. If zero exact matches, rank similar names deterministically.
6. If multiple exact normalized matches exist, show all candidates and require selection.

Suggested deterministic ranking:

- Exact strength match first
- Normalized full-name exactness
- Longest common subsequence or Levenshtein/normalized edit distance
- Jaro-Winkler or trigram score
- Package/dosage tie-breakers only as display/context, not uncertain identity evidence
- A visible confidence reason and candidate rank

If a top suggestion is still ambiguous, no automatic assignment.

AI assessment:

- Not required for the proposed catalog size and structured name/strength fields.
- Deterministic normalized exact matching plus fuzzy ranking is explainable and offline.
- AI would add external API cost, privacy risk, nondeterminism, and dependency/network requirements.
- AI should be considered only after a sample is measured and deterministic matching is shown inadequate.

## Duplicate Excel rows

A duplicate is detected after a row has been resolved to a central product ID.

Every duplicate group should show:

- All Excel source rows
- Resolved product details
- Current offer values for the provider
- Conflicting/new values

Resolution options:

- Keep a selected row
- Skip all rows in the duplicate group
- Edit resolution through a row-level Admin choice

Duplicate groups must block confirmation until resolved or explicitly skipped. Conflicting duplicate rows must never be silently merged.

## Unresolved-row handling

For exact failure or no reliable suggestion:

- Mark unresolved.
- Show ranked candidates, if any.
- Allow manual catalog search.
- Allow selecting one candidate explicitly.
- Allow skipping the row.
- Do not silently create a new central product.

Skipped unresolved rows should be excluded from both Create and Add and reported in the final summary.

## Create versus Add summary

Create summary should show:

- imported/new offers
- existing offers updated
- referenced offers absent and set unavailable
- unreferenced offers absent and deleted
- skipped unresolved rows
- duplicate/conflict resolutions

Add summary should show:

- imported existing offers updated
- missing new offers inserted
- absent existing offers unchanged
- stock/availability changes
- skipped rows

## Files likely to change for implementation

Future implementation would likely touch:

- `MedSupply/src/app/index.tsx`
- `MedSupply/src/app/layouts/admin_offers_management_layout/index.tsx`
- `MedSupply/src/app/layouts/provider_details_layout/index.tsx`
- New bulk-import layout and styles
- `MedSupply/src/app/components/product_card/index.tsx` reuse
- `MedSupply/src/app/components/searchable_paginated_dropdown/index.tsx` reuse/manual selection
- `MedSupply/src/app/models/data_types.ts`
- `MedSupply/src/app/models/database.ts`
- `MedSupply/src/app/models/ioc_container.ts`
- `MedSupply/src/app/models/supabase_database.ts`
- `MedSupply/src/app/i18n.ts` with approved keys
- New migration files for stock NULL support and bulk RPCs
- Maybe report not application source

No files or dependencies were changed during this investigation.

## Required approvals and risks

### Database approval

Required for:

- Nullable stock representation
- Bulk RPC creation
- Create/Replace replacement behavior for referenced offers
- Stock predicate/RPC modifications
- Product image or offer image ambiguity

### Dependency approval

Required for:

- `.xlsx` parser
- Local file picker package

### UX approval

Decisions needed:

- First worksheet only or worksheet selection
- Similarity threshold and maximum suggestion count
- Whether blank/0 stock means limitless
- Whether Create replaces without retaining referenced historical offers unavailable
- Whether duplicate resolution allows keeping one row or requires explicit row selection

### Risk

- Highest risk: physical delete versus historical reference.
- High risk: stock semantics and checkout behavior changes.
- High risk: bulk partial mutation if Add/Create is implemented through repeated single-row RPC calls.
- Medium risk: ambiguous matching and medicine identity confusion.
- Medium risk: Excel numeric/date parsing and localized numeric separators.
- Medium risk: large files and transaction duration.

## Deployed evidence status

Source-migration and existing `database_schema.json` evidence were inspected.

Live deployed database verification was not performed with privileged credentials in this investigation. Therefore:

- Deployed stock nullability is not live-confirmed.
- Deployed offers/RPC definitions are source/snapshot evidence only.
- Deployed foreign-key delete behavior is source-migration evidence only.
- Deployed migrations for current image fields and offer behavior may differ.

## Translation keys needing future approval

Likely new keys only if implementation proceeds:

- English: `bulkOfferImport` / Arabic: `استيراد العروض بالجملة`
- English: `bulkOfferCreate` / Arabic: `استبدال العروض`
- English: `bulkOfferAdd` / Arabic: `إضافة وتحديث العروض`
- English: `selectExcelFile` / Arabic: `اختيار ملف Excel`
- English: `unresolvedProductMatch` / Arabic: `لم يتم تحديد المطابق للمنتج`
- English: `duplicateResolvedProduct` / Arabic: `منتج متكرر تم تحديده أكثر من مرة`
- English: `reviewImportSummary` / Arabic: `مراجعة ملخص الاستيراد`
- English: `confirmBulkImport` / Arabic: `تأكيد الاستيراد بالجملة`
- English: `bulkImportSuccess` / Arabic: `تم الاستيراد بالجملة بنجاح`

Exact keys and values would require user review before `i18n.ts` changes.
