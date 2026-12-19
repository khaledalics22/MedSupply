# Step 3.5 - Complete Admin Workflow Localization

## Changed Files

- `src/app/utils/localization.ts`
  - Added a small fallback helper over the existing `t(...)` localization mechanism.
- `src/app/layouts/admin_offer_detail_layout/index.tsx`
- `src/app/layouts/admin_offers_management_layout/index.tsx`
- `src/app/layouts/admin_offer_form_layout/index.tsx`
- `src/app/layouts/admin_offer_excel_import_layout/index.tsx`
- `src/app/layouts/provider_details_layout/index.tsx`
- `src/app/layouts/provider_form_layout/index.tsx`
- `src/app/layouts/provider_management_layout/index.tsx`
- `src/app/layouts/admin_orders_layout/index.tsx`
- `src/app/layouts/admin_product_detail_layout/index.tsx`
- `src/app/layouts/admin_product_overview_layout/index.tsx`
- `src/app/utils/offer_excel.ts`

## Validation

- Ran `./node_modules/.bin/tsc --noEmit`.
- Result: passed with no TypeScript output or errors.
- Expo and Docker were not started.
- `src/app/i18n.ts` and all translation dictionaries were not modified.
- Supabase, SQL, migrations, and RPC definitions were not changed or contacted.

## Remaining Hardcoded English Review

- Technical Excel column names such as `Product Name`, `Strength`, `Consumer Price`, `Discount Percentage`, and `Stock Quantity` remain as fixed import header contract values; they are data-format identifiers, not display copy.
- Database enum/status values, RPC names, SQL column names, colors, URLs, and date-format placeholders remain intentionally technical and are not user-facing translations.
- Remaining display copy uses the existing `t(...)` mechanism or the missing-key fallback helper `lt(...)`.

## Missing Translation Keys — Copy Ready

### Admin Offer Details

| Key | English | Arabic |
|---|---|---|
| `unableLoadOfferDetails` | Unable to load offer details. | تعذر تحميل تفاصيل العرض. |
| `offerNotFound` | Offer not found. | العرض غير موجود. |
| `providerTypeLabel` | Provider Type | نوع المورّد |

### Admin Offers Management

| Key | English | Arabic |
|---|---|---|
| `recentlyUpdated` | Recently updated | الأحدث تحديثًا |
| `searchTooBroad` | Search is too broad. Type at least 3 characters. | البحث واسع جدًا. اكتب 3 أحرف على الأقل. |

### Admin Offer Form

| Key | English | Arabic |
|---|---|---|
| `unableLoadOfferFormData` | Unable to load offer form data. | تعذر تحميل بيانات نموذج العرض. |
| `stockQuantityNonNegativeInteger` | Stock quantity must be a non-negative integer. | كمية المخزون يجب أن تكون عددًا صحيحًا غير سالب. |
| `offerInactiveProviderUnavailable` | An offer cannot be available while the provider is inactive. | لا يمكن تفعيل عرض لمورّد غير نشط. |
| `barcode` | Barcode | الباركود |
| `sourceId` | Source ID | معرّف المصدر |
| `sourceSlug` | Source slug | رمز المصدر |

### Excel Import — Workflow

| Key | English | Arabic |
|---|---|---|
| `excelUnableMatchRows` | Unable to match file rows. | تعذر مطابقة صفوف الملف. |
| `excelStorageUnavailable` | Unable to access a storage directory. | تعذر الوصول إلى مجلد التخزين. |
| `excelTemplateSaved` | Excel template saved in the app document directory. | تم حفظ قالب Excel في مجلد التطبيق. |
| `excelTemplateDownloaded` | Excel template downloaded. | تم تنزيل قالب Excel. |
| `excelUnableDownloadTemplate` | Unable to download the Excel template. | تعذر تنزيل قالب Excel. |
| `excelUnableReadFile` | Unable to read the Excel file. | تعذر قراءة ملف Excel. |
| `excelUnableUpdatePreview` | Unable to update the preview. | تعذر تحديث المعاينة. |
| `excelDuplicateProductSubmit` | Duplicate products cannot be submitted. | يتعذر إرسال منتج مكرر. |
| `excelImportSuccessProvider` | Import completed successfully for {{provider}}. | تم الاستيراد بنجاح للمورّد {{provider}}. |
| `excelReplaceConfirmMessage` | Create will replace existing offers for {{provider}}. Continue? | سيؤدي الإنشاء إلى استبدال عروض المورّد {{provider}}. هل تريد المتابعة؟ |
| `excelSelectedProviderFallback` | the selected provider | المورّد المحدد |
| `excelNewOffersSummary` | New offers | عروض جديدة |
| `excelExistingOffersSummary` | Existing offers | عروض موجودة |
| `excelUnmatchedSummary` | Unmatched | غير مطابق |
| `excelAmbiguousSummary` | Ambiguous | مطابقات متعددة |
| `excelDuplicatesSummary` | Duplicates | تكرارات |
| `excelProductNameInFile` | Product Name in file | اسم المنتج في الملف |
| `excelMatchedCatalogProduct` | Matched catalog product | المنتج المطابق في الكتالوج |
| `excelSelectManualCandidate` | Select the matching catalog product manually | اختر المنتج المطابق يدويًا |
| `excelImportResultSummary` | Provider: {{provider}} • Inserted: {{inserted}} • Updated: {{updated}} | المورّد: {{provider}} • تمت الإضافة: {{inserted}} • تم التحديث: {{updated}} |
| `excelImportCreateSummary` | Deleted: {{deleted}} • Retained unavailable: {{retained}} | تم الحذف: {{deleted}} • تم الاحتفاظ به كغير متاح: {{retained}} |

### Excel Import — Validation and Matching

| Key | English | Arabic |
|---|---|---|
| `excelFieldRequired` | {{label}} is required. | {{label}} مطلوب. |
| `excelFieldNumeric` | {{label}} must be numeric. | يجب أن يكون {{label}} رقميًا. |
| `excelFieldRange` | {{label}} must be between {{minimum}} and {{maximum}}. | يجب أن يكون {{label}} بين {{minimum}} و{{maximum}}. |
| `excelFieldDecimalPlaces` | {{label}} must have no more than 2 decimal places. | يجب ألا يزيد {{label}} عن منزلتين عشريتين. |
| `excelStockNegative` | Stock Quantity cannot be negative. | لا يمكن أن تكون كمية المخزون سالبة. |
| `excelStockDecimal` | Stock Quantity must be an integer; decimal values are invalid. | يجب أن تكون كمية المخزون عددًا صحيحًا؛ القيم العشرية غير صالحة. |
| `excelStockInvalid` | Stock Quantity must be a non-negative integer or empty. | يجب أن تكون كمية المخزون عددًا صحيحًا غير سالب أو فارغة. |
| `excelStockRange` | Stock Quantity must be an integer between 0 and 2147483647. | يجب أن تكون كمية المخزون عددًا صحيحًا بين 0 و2147483647. |
| `excelCouldNotRead` | The Excel file could not be read. | تعذر قراءة ملف Excel. |
| `excelNoWorksheets` | The Excel file contains no worksheets. | لا يحتوي ملف Excel على أوراق عمل. |
| `excelSheetUnreadable` | The first worksheet is empty or unreadable. | ورقة العمل الأولى فارغة أو غير قابلة للقراءة. |
| `excelFileEmpty` | The Excel file is empty. | ملف Excel فارغ. |
| `excelMissingRequiredColumns` | Missing required columns: {{columns}}. | الأعمدة المطلوبة مفقودة: {{columns}}. |
| `excelUnsupportedColumns` | Unsupported columns: {{columns}}. | أعمدة غير مدعومة: {{columns}}. |
| `excelProductNameRequired` | Product Name is required. | اسم المنتج مطلوب. |
| `excelNoDataRows` | The Excel file contains no data rows. | لا يحتوي ملف Excel على صفوف بيانات. |
| `excelTemplateSheetName` | Offer Import | استيراد العروض |
| `excelProviderInactiveDeleted` | The selected provider is inactive or deleted. | المورّد المحدد غير نشط أو محذوف. |
| `excelMultipleExactMatches` | Multiple exact catalog matches exist. Select one candidate explicitly. | توجد عدة تطابقات دقيقة في الكتالوج. اختر مرشحًا واحدًا بوضوح. |
| `excelNoMatchingProduct` | No matching product was found in the central catalog. | لم يتم العثور على منتج مطابق في الكتالوج المركزي. |
| `excelNoExactMatch` | No exact match was found. Select a candidate explicitly; no product has been chosen automatically. | لم يتم العثور على تطابق دقيق. اختر مرشحًا يدويًا؛ لم يتم اختيار أي منتج تلقائيًا. |
| `excelDuplicateRow` | Duplicate row in the Excel file. Explicitly use only one row or skip duplicate rows. | صف مكرر في ملف Excel. استخدم صفًا واحدًا فقط أو تخطَّ الصفوف المكررة. |
| `excelExistingOfferReplace` | Existing offer will be replaced in the uploaded Create set. | سيتم استبدال العرض الموجود ضمن مجموعة الإنشاء التي تم تحميلها. |
| `excelExistingOfferUpdate` | Existing offer will be updated with the imported consumer price, discount, and stock. | سيتم تحديث العرض الموجود بسعر المستهلك والخصم والمخزون المستوردين. |
| `excelDuplicateResolvedProduct` | Multiple rows resolve to the same catalog product. Explicitly use only one row or skip duplicate rows. | تحوّل عدة صفوف إلى نفس منتج الكتالوج. استخدم صفًا واحدًا فقط أو تخطَّ الصفوف المكررة. |
| `excelChooseDuplicateResolution` | Choose Use or Skip for this duplicate row. | اختر استخدام أو تخطي لهذا الصف المكرر. |
| `excelExactlyOneDuplicateUse` | Exactly one row in each duplicate group must be marked Use. | يجب تحديد صف واحد فقط على أنه استخدام في كل مجموعة مكررة. |
| `excelRowExplicitlySkipped` | This row is explicitly skipped and will not be imported. | تم تخطي هذا الصف بوضوح ولن يتم استيراده. |

### Provider Management and Details

| Key | English | Arabic |
|---|---|---|
| `providerDetailsTitle` | Provider Details | تفاصيل المورّد |
| `providerNotFound` | Provider not found | المورّد غير موجود |
| `editProvider` | Edit Provider | تعديل المورّد |
| `providerManagementTitle` | Provider Management | إدارة المورّدين |
| `noProvidersFound` | No providers found. | لا يوجد مورّدون. |
| `associatedProducts` | Associated Products | المنتجات المرتبطة |
| `noAssociatedProducts` | No associated products. | لا توجد منتجات مرتبطة. |
| `associatedOffers` | Associated Offers | العروض المرتبطه |
| `noAssociatedOffers` | No associated offers. | لا توجد عروض مرتبطة. |
| `deactivateProviderQuestion` | Deactivate provider? | تعطيل المورّد؟ |
| `activateProviderQuestion` | Activate provider? | تفعيل المورّد؟ |
| `unableLoadProviderDetails` | Unable to load provider details. | تعذر تحميل بيانات المورّد. |
| `unableUpdateProviderStatus` | Unable to update provider status. | تعذر تحديث حالة المورّد. |

### Provider Form

| Key | English | Arabic |
|---|---|---|
| `unableLoadProvider` | Unable to load provider. | تعذر تحميل المورّد. |
| `providerNamePhoneRequired` | Name and phone are required. | الاسم ورقم الهاتف مطلوبان. |
| `providerEmailInvalid` | Email is invalid. | البريد الإلكتروني غير صالح. |
| `providerRatingRange` | Rating must be from 0 to 5. | يجب أن يكون التقييم بين 0 و5. |
| `deliveryCoverageStillLoading` | Delivery coverage is still loading. | نطاقات التوصيل ما زالت قيد التحميل. |
| `providerUpdatedSuccess` | Provider updated successfully. | تم تحديث المورّد بنجاح. |
| `providerAddedSuccess` | Provider added successfully. | تمت إضافة المورّد بنجاح. |
| `unableSaveProvider` | Unable to save provider. | تعذر حفظ المورّد. |
| `addProvider` | Add Provider | إضافة مورّد |
| `providerNameRequired` | Provider Name * | اسم المورّد * |
| `saveProviderChangesQuestion` | Save provider changes? | حفظ تغييرات المورّد؟ |
| `addProviderQuestion` | Add provider? | إضافة المورّد؟ |

### Admin Orders and Products

| Key | English | Arabic |
|---|---|---|
| `invalidDateRange` | Please enter a valid date range. | يرجى إدخال نطاق تاريخ صالح. |
| `invalidDateOrder` | Start date cannot be after end date. | يجب ألا يتجاوز تاريخ البداية تاريخ النهاية. |
| `unknownProvider` | Unknown provider | مورّد غير معروف |
| `viewOrderDetails` | View order details | عرض تفاصيل الطلب |
| `unableLoadProductDetails` | Unable to load product details. | تعذر تحميل بيانات تفاصيل المنتج. |
| `catalogProductNotFound` | Product not found. | المنتج غير موجود. |
