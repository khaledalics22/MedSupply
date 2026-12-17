import * as XLSX from 'xlsx';

export type OfferExcelMatchStatus = 'existing_offer' | 'new_offer' | 'unmatched' | 'ambiguous' | 'duplicate' | 'skipped';
export type OfferExcelOperation = 'create' | 'add';
export type OfferExcelRowResolution = 'use' | 'skip';

export interface OfferExcelCatalogProduct {
  id: string;
  name: string;
  arabicName?: string;
  strength: string;
}

export interface OfferExcelRowSelection {
  candidateId?: string;
  resolution?: OfferExcelRowResolution;
}

export interface ParsedOfferExcelRow {
  rowNumber: number;
  productName: string;
  strength: string;
  consumerPrice: number;
  discountPercentage: number;
  stockQuantity: number | null;
  messages: string[];
}

export interface OfferExcelPreviewRow extends ParsedOfferExcelRow {
  productId?: string;
  resolvedProductName?: string;
  resolvedStrength?: string;
  candidates: OfferExcelCatalogProduct[];
  matchStatus: OfferExcelMatchStatus;
  duplicateInFile: boolean;
  duplicateResolvedProduct: boolean;
  existingOfferConflict: boolean;
  resolution?: OfferExcelRowResolution;
  valid: boolean;
}

export interface OfferExcelParseResult {
  rows: ParsedOfferExcelRow[];
  errors: string[];
}

export const OFFER_EXCEL_HEADERS = [
  'Product Name',
  'Strength',
  'Consumer Price',
  'Discount Percentage',
  'Stock Quantity',
] as const;

const OFFER_EXCEL_REQUIRED_HEADERS = [
  'Product Name',
  'Strength',
  'Consumer Price',
  'Discount Percentage',
] as const;

const REQUIRED_NORMALIZED_HEADERS = ['product_name', 'strength', 'consumer_price', 'discount_percentage'] as const;

function textValue(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
}

function normalizeHeader(value: unknown): string {
  return textValue(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function normalizeOfferExcelText(value: string): string {
  return textValue(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function decimalValue(value: unknown, minimum: number, maximum: number, label: string): { value?: number; error?: string } {
  const text = textValue(value);
  if (!text) return { error: `${label} is required.` };
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return { error: `${label} must be numeric.` };
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    return { error: `${label} must be between ${minimum} and ${maximum}.` };
  }
  const decimalPart = text.includes('.') ? text.split('.')[1] : '';
  if (decimalPart.length > 2) return { error: `${label} must have no more than 2 decimal places.` };
  return { value: parsed };
}

function stockValue(value: unknown): { value?: number | null; error?: string } {
  const text = textValue(value);
  if (!text) return { value: null };
  if (!/^\d+$/.test(text)) {
    if (/^-/.test(text)) return { error: 'Stock Quantity cannot be negative.' };
    if (/^\d+\.\d+$/.test(text)) return { error: 'Stock Quantity must be an integer; decimal values are invalid.' };
    return { error: 'Stock Quantity must be a non-negative integer or empty.' };
  }
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 2147483647) {
    return { error: 'Stock Quantity must be an integer between 0 and 2147483647.' };
  }
  return { value: parsed };
}

export function parseOfferExcel(input: ArrayBuffer | Uint8Array | string, inputType: 'array' | 'base64' = 'array'): OfferExcelParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(input as never, { type: inputType, cellDates: false });
  } catch {
    return { rows: [], errors: ['The Excel file could not be read.'] };
  }

  if (!workbook.SheetNames.length) return { rows: [], errors: ['The Excel file contains no worksheets.'] };
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return { rows: [], errors: ['The first worksheet is empty or unreadable.'] };

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true }) as unknown[][];
  if (!matrix.length) return { rows: [], errors: ['The Excel file is empty.'] };

  const headers = matrix[0].map(normalizeHeader);
  const missing = REQUIRED_NORMALIZED_HEADERS.filter((header) => !headers.includes(header));
  const allowed = new Set(['product_name', 'strength', 'consumer_price', 'discount_percentage', 'stock_quantity']);
  const unknown = headers.filter((header) => header && !allowed.has(header));

  if (missing.length) {
    return { rows: [], errors: [`Missing required columns: ${OFFER_EXCEL_REQUIRED_HEADERS.filter((header) => !headers.includes(normalizeHeader(header))).join(', ')}.`] };
  }
  if (unknown.length) return { rows: [], errors: [`Unsupported columns: ${unknown.join(', ')}.`] };

  const index = Object.fromEntries(headers.map((header, columnIndex) => [header, columnIndex])) as Record<string, number>;
  const rows: ParsedOfferExcelRow[] = [];
  const dataErrors: string[] = [];

  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
    const cells = matrix[rowIndex];
    if (!cells || cells.every((cell) => cell == null || textValue(cell) === '')) continue;

    const rowNumber = rowIndex + 1;
    const productName = textValue(cells[index.product_name]);
    const strength = textValue(cells[index.strength]);
    const price = decimalValue(cells[index.consumer_price], 0, 9999999999.99, 'Consumer Price');
    const discount = decimalValue(cells[index.discount_percentage], 0, 100, 'Discount Percentage');
    const stock = stockValue(cells[index.stock_quantity]);

    const rowErrors: string[] = [];
    if (!productName) rowErrors.push('Product Name is required.');
    if (price.error) rowErrors.push(price.error);
    if (discount.error) rowErrors.push(discount.error);
    if (stock.error) rowErrors.push(stock.error);

    if (rowErrors.length) dataErrors.push(`Row ${rowNumber}: ${rowErrors.join(' ')}`);

    rows.push({
      rowNumber,
      productName,
      strength,
      consumerPrice: price.value ?? 0,
      discountPercentage: discount.value ?? 0,
      stockQuantity: stock.value ?? null,
      messages: rowErrors,
    });
  }

  if (!rows.length && !dataErrors.length) return { rows: [], errors: ['The Excel file contains no data rows.'] };
  return { rows, errors: dataErrors };
}

export function createOfferExcelTemplate(): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet([
    [...OFFER_EXCEL_HEADERS],
    [null, null, null, null, null],
  ]);
  sheet['!cols'] = [
    { wch: 32 },
    { wch: 18 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Offer Import');
  return workbook;
}

function candidateMatchesName(queryName: string, candidateName: string): boolean {
  const query = normalizeOfferExcelText(queryName);
  const candidate = normalizeOfferExcelText(candidateName);
  if (!query || !candidate) return false;
  if (query === candidate) return true;
  return query.length >= 3 && candidate.length >= 3 && (candidate.includes(query) || query.includes(candidate));
}

export function validateOfferExcelMatches(
  rows: ParsedOfferExcelRow[],
  catalog: OfferExcelCatalogProduct[],
  existingOfferIds: Set<string>,
  providerActive: boolean,
  selections: Record<number, OfferExcelRowSelection> = {},
  operation: OfferExcelOperation = 'add',
): OfferExcelPreviewRow[] {
  const rawDuplicateCounts = new Map<string, number>();
  rows.forEach((row) => {
    const key = `${normalizeOfferExcelText(row.productName)}|${normalizeOfferExcelText(row.strength)}`;
    rawDuplicateCounts.set(key, (rawDuplicateCounts.get(key) ?? 0) + 1);
  });

  const initial = rows.map((row): OfferExcelPreviewRow => {
    const messages: string[] = [...row.messages];
    if (!providerActive) messages.push('The selected provider is inactive or deleted.');

    const exactMatches = catalog.filter((product) =>
      normalizeOfferExcelText(product.name) === normalizeOfferExcelText(row.productName)
      && normalizeOfferExcelText(product.strength) === normalizeOfferExcelText(row.strength)
    );

    let candidates: OfferExcelCatalogProduct[] = [];
    let productId: string | undefined;
    let resolvedProductName: string | undefined;
    let resolvedStrength: string | undefined;
    let matchStatus: OfferExcelMatchStatus = 'unmatched';

    if (exactMatches.length === 1) {
      productId = exactMatches[0].id;
      resolvedProductName = exactMatches[0].name;
      resolvedStrength = exactMatches[0].strength;
      matchStatus = 'new_offer';
    } else if (exactMatches.length > 1) {
      candidates = exactMatches;
      const selectedId = selections[row.rowNumber]?.candidateId;
      const selected = exactMatches.find((candidate) => candidate.id === selectedId);
      if (selected) {
        productId = selected.id;
        resolvedProductName = selected.name;
        resolvedStrength = selected.strength;
        matchStatus = 'new_offer';
      } else {
        matchStatus = 'ambiguous';
        messages.push('Multiple exact catalog matches exist. Select one candidate explicitly.');
      }
    } else {
      candidates = catalog.filter((product) => candidateMatchesName(row.productName, product.name));
      const selectedId = selections[row.rowNumber]?.candidateId;
      if (selectedId) {
        const selected = candidates.find((candidate) => candidate.id === selectedId) ?? catalog.find((candidate) => candidate.id === selectedId);
        if (selected) {
          productId = selected.id;
          resolvedProductName = selected.name;
          resolvedStrength = selected.strength;
          matchStatus = 'new_offer';
        }
      }
      if (!candidates.length) {
        messages.push('No matching product was found in the central catalog.');
      } else if (!productId) {
        matchStatus = 'ambiguous';
        messages.push('No exact match was found. Select a candidate explicitly; no product has been chosen automatically.');
      }
    }

    const rawKey = `${normalizeOfferExcelText(row.productName)}|${normalizeOfferExcelText(row.strength)}`;
    const duplicateInFile = (rawDuplicateCounts.get(rawKey) ?? 0) > 1;
    if (duplicateInFile) messages.push('Duplicate row in the Excel file. Explicitly use only one row or skip duplicate rows.');

    if (productId && existingOfferIds.has(productId)) {
      matchStatus = 'existing_offer';
      messages.push(operation === 'create'
        ? 'Existing offer conflict: Create will replace the selected provider offers. Use this row or skip it explicitly.'
        : 'Existing offer conflict: Add will upsert this offer. Use this row or skip it explicitly.');
    }

    const resolution = selections[row.rowNumber]?.resolution;
    if (resolution === 'skip') matchStatus = 'skipped';

    return {
      ...row,
      productId,
      resolvedProductName,
      resolvedStrength,
      candidates,
      matchStatus,
      duplicateInFile,
      duplicateResolvedProduct: false,
      existingOfferConflict: Boolean(productId && existingOfferIds.has(productId)),
      resolution,
      valid: false,
      messages,
    };
  });

  const resolvedCounts = new Map<string, number>();
  initial.forEach((row) => {
    if (row.productId) resolvedCounts.set(row.productId, (resolvedCounts.get(row.productId) ?? 0) + 1);
  });

  const rawGroups = new Map<string, OfferExcelPreviewRow[]>();
  initial.forEach((row) => {
    const key = `${normalizeOfferExcelText(row.productName)}|${normalizeOfferExcelText(row.strength)}`;
    const group = rawGroups.get(key) ?? [];
    group.push(row);
    rawGroups.set(key, group);
  });

  const resolvedGroups = new Map<string, OfferExcelPreviewRow[]>();
  initial.forEach((row) => {
    if (!row.productId) return;
    const group = resolvedGroups.get(row.productId) ?? [];
    group.push(row);
    resolvedGroups.set(row.productId, group);
  });

  return initial.map((row) => {
    const messages = [...row.messages];
    const resolution = selections[row.rowNumber]?.resolution;

    const duplicateResolvedProduct = Boolean(row.productId && (resolvedCounts.get(row.productId) ?? 0) > 1);
    if (duplicateResolvedProduct) messages.push('Multiple rows resolve to the same catalog product. Explicitly use only one row or skip duplicate rows.');

    if (row.duplicateInFile || duplicateResolvedProduct) {
      let duplicateGroups: OfferExcelPreviewRow[][] = [];
      if (row.duplicateInFile) {
        const key = `${normalizeOfferExcelText(row.productName)}|${normalizeOfferExcelText(row.strength)}`;
        duplicateGroups.push(rawGroups.get(key) ?? []);
      }
      if (duplicateResolvedProduct && row.productId) {
        duplicateGroups.push(resolvedGroups.get(row.productId) ?? []);
      }
      const unresolved = duplicateGroups.some((group) => !group.every((member) => member.rowNumber === row.rowNumber ? resolution != null : selections[member.rowNumber]?.resolution != null));
      const useCount = duplicateGroups.reduce((count, group) => count + group.filter((member) => selections[member.rowNumber]?.resolution === 'use').length, 0);
      if (!resolution) messages.push('Choose Use or Skip for this duplicate row.');
      if (resolution === 'use' && (unresolved || useCount !== duplicateGroups.length)) {
        messages.push('Exactly one row in each duplicate group must be marked Use.');
      }
      if (resolution === 'skip') {
        row.matchStatus = 'skipped';
      }
    }

    if (row.existingOfferConflict && !resolution) {
      messages.push('Choose Use or Skip for this existing-offer conflict.');
    }

    const resolutionMessages = resolution === 'use'
      ? messages.filter((message) =>
        !message.startsWith('Duplicate row in the Excel file.')
        && !message.startsWith('Multiple rows resolve to the same catalog product.')
        && !message.startsWith('Choose Use or Skip')
        && !message.startsWith('Exactly one row')
        && !message.startsWith('Existing offer conflict:')
      )
      : messages;

    let valid = resolutionMessages.length === 0
      && row.resolution !== 'skip'
      && Boolean(row.productId)
      && row.matchStatus !== 'ambiguous'
      && row.matchStatus !== 'unmatched';

    if (row.duplicateInFile || duplicateResolvedProduct) {
      if (!resolution) valid = false;
      if (resolution === 'use') {
        const rawKey = `${normalizeOfferExcelText(row.productName)}|${normalizeOfferExcelText(row.strength)}`;
        const rawGroup = rawGroups.get(rawKey) ?? [];
        const resolvedGroup = row.productId ? (resolvedGroups.get(row.productId) ?? []) : [];
        const rawUseCount = rawGroup.filter((member) => selections[member.rowNumber]?.resolution === 'use').length;
        const resolvedUseCount = resolvedGroup.filter((member) => selections[member.rowNumber]?.resolution === 'use').length;
        valid = valid && (!row.duplicateInFile || rawUseCount === 1) && (!duplicateResolvedProduct || resolvedUseCount === 1);
      }
    }

    if (row.existingOfferConflict && resolution !== 'use' && resolution !== 'skip') valid = false;

    if (resolution === 'skip') {
      return { ...row, matchStatus: 'skipped', duplicateResolvedProduct, valid: false, resolution: 'skip', messages: ['This row is explicitly skipped and will not be imported.'] };
    }

    if (!valid && row.matchStatus !== 'ambiguous' && row.matchStatus !== 'unmatched' && row.matchStatus !== 'existing_offer') {
      row.matchStatus = duplicateResolvedProduct || row.duplicateInFile ? 'duplicate' : row.matchStatus;
    }

    return {
      ...row,
      matchStatus: valid && row.matchStatus === 'new_offer' ? 'new_offer' : (row.matchStatus === 'existing_offer' ? 'existing_offer' : row.matchStatus),
      duplicateResolvedProduct,
      valid,
      messages,
    };
  });
}
