import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ExpoFileSystem from 'expo-file-system/legacy';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as XLSX from 'xlsx';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import type { OfferExcelCatalogProduct, OfferExcelOperation, OfferExcelRowSelection, ParsedOfferExcelRow, OfferExcelPreviewRow } from '../../utils/offer_excel';
import { createOfferExcelTemplate, parseOfferExcel, validateOfferExcelMatches } from '../../utils/offer_excel';
import { useAppState } from '../../state/app_state';
import SearchablePaginatedDropdown from '../../components/searchable_paginated_dropdown';
import { iocContainer } from '../../models/ioc_container';
import type { BulkOfferImportResult } from '../../models/data_types';
import { lt } from '../../utils/localization';
import styles from './styles';

type ProviderOption = { id: string; name: string; providerType: 'store' | 'manufacturer'; status: 'active' | 'inactive' };

export default function AdminOfferExcelImportLayout({ onBack, onSuccess, initialProviderId }: { onBack: () => void; onSuccess: () => void; initialProviderId?: string }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const [selectedProvider, setSelectedProvider] = useState<ProviderOption | undefined>();
  const [parsedRows, setParsedRows] = useState<ParsedOfferExcelRow[]>([]);
  const [previewRows, setPreviewRows] = useState<OfferExcelPreviewRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [operation, setOperation] = useState<OfferExcelOperation>('add');
  const [selections, setSelections] = useState<Record<number, OfferExcelRowSelection>>({});
  const [catalogCache, setCatalogCache] = useState<OfferExcelCatalogProduct[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<BulkOfferImportResult | undefined>();

  const summary = useMemo(() => ({
    total: previewRows.length,
    valid: previewRows.filter((row) => row.valid).length,
    invalid: previewRows.filter((row) => !row.valid).length,
    newOffers: previewRows.filter((row) => row.valid && row.matchStatus === 'new_offer').length,
    existingOffers: previewRows.filter((row) => row.matchStatus === 'existing_offer').length,
    unmatched: previewRows.filter((row) => row.matchStatus === 'unmatched').length,
    ambiguous: previewRows.filter((row) => row.matchStatus === 'ambiguous').length,
    duplicates: previewRows.filter((row) => row.matchStatus === 'duplicate' || row.duplicateInFile || row.duplicateResolvedProduct).length,
    skipped: previewRows.filter((row) => row.matchStatus === 'skipped').length,
  }), [previewRows]);

  const fetchProviderPage = async (offset: number, search: string): Promise<ProviderOption[]> => {
    if (!supabase) throw new Error('Supabase is not configured.');
    let query = supabase
      .from('providers')
      .select('id,name,provider_type,status')
      .is('deleted_at', null)
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + 24);
    if (search) {
      const escaped = search.replace(/([%_])/g, '\\$1');
      query = query.ilike('name', `%${escaped}%`);
    }
    const { data, error: queryError } = await query;
    if (queryError) throw queryError;
    return (data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      providerType: String(row.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
      status: String(row.status) === 'inactive' ? 'inactive' : 'active',
    }));
  };

  const matchRows = async (
    provider: ProviderOption,
    rows: ParsedOfferExcelRow[],
    nextSelections: Record<number, OfferExcelRowSelection> = selections,
    nextOperation: OfferExcelOperation = operation,
  ) => {
    if (!supabase) throw new Error('Supabase is not configured.');

    const catalogById = new Map<string, OfferExcelCatalogProduct>();
    const uniqueNames = Array.from(new Set(rows.map((row) => row.productName.trim()).filter(Boolean)));

    for (const name of uniqueNames) {
      const escaped = name.replace(/([%_])/g, '\\$1');
      const { data: products, error: productError } = await supabase
        .from('products')
        .select('id,name,arabic_name,strength')
        .ilike('name', `%${escaped}%`)
        .limit(100);
      if (productError) throw productError;
      (products ?? []).forEach((row) => {
        const catalogProduct: OfferExcelCatalogProduct = {
          id: String(row.id),
          name: String(row.name ?? ''),
          arabicName: row.arabic_name == null ? undefined : String(row.arabic_name),
          strength: row.strength == null ? '' : String(row.strength),
        };
        catalogById.set(catalogProduct.id, catalogProduct);
      });
    }

    const catalog = Array.from(catalogById.values());
    setCatalogCache(catalog);

    const existingOfferIds = new Set<string>();
    const catalogIds = catalog.map((product) => product.id);
    for (let offset = 0; offset < catalogIds.length; offset += 100) {
      const chunk = catalogIds.slice(offset, offset + 100);
      if (!chunk.length) continue;
      const { data: offers, error: offerError } = await supabase
        .from('product_offers')
        .select('product_id')
        .eq('provider_id', provider.id)
        .in('product_id', chunk);
      if (offerError) throw offerError;
      (offers ?? []).forEach((row) => existingOfferIds.add(String(row.product_id)));
    }

    return validateOfferExcelMatches(rows, catalog, existingOfferIds, provider.status === 'active', nextSelections, nextOperation, language);
  };

  const handleProviderSelect = async (provider: ProviderOption) => {
    setSelectedProvider(provider);
    setSelections({});
    setSubmissionResult(undefined);
    setError('');
    setMessage('');
    if (!parsedRows.length) return;
    setLoading(true);
    try {
      setPreviewRows(await matchRows(provider, parsedRows, {}));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : lt('excelUnableMatchRows', language));
    } finally {
      setLoading(false);
    }
  };

  const downloadTemplate = async () => {
    setError('');
    setMessage('');
    try {
      const workbook = createOfferExcelTemplate();
      const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });

      if (Platform.OS === 'web') {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'medsupply_offer_template.xlsx';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
      } else {
        const directory = ExpoFileSystem.documentDirectory ?? ExpoFileSystem.cacheDirectory;
        if (!directory) throw new Error(lt('excelStorageUnavailable', language));
        const uri = `${directory}medsupply_offer_template.xlsx`;
        await ExpoFileSystem.writeAsStringAsync(uri, base64, { encoding: ExpoFileSystem.EncodingType.Base64 });
        setMessage(lt('excelTemplateDownloaded', language));
        return;
      }
      setMessage(isArabic ? 'تم تنزيل قالب Excel.' : 'Excel template downloaded.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : lt('excelUnableDownloadTemplate', language));
    }
  };

  const uploadFile = async () => {
    setError('');
    setMessage('');
    if (!selectedProvider) {
      setError(t('excelSelectProviderFirst', language));
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) throw new Error(t('excelNoFileSelected', language));

      setLoading(true);
      setSelections({});
      setSubmissionResult(undefined);
      setError('');
      let parsed;
      if (Platform.OS === 'web') {
        const response = await fetch(asset.uri);
        const buffer = await response.arrayBuffer();
        parsed = parseOfferExcel(buffer, 'array', language);
      } else {
        const base64 = await ExpoFileSystem.readAsStringAsync(asset.uri, { encoding: ExpoFileSystem.EncodingType.Base64 });
        parsed = parseOfferExcel(base64, 'base64', language);
      }

      setFileName(asset.name);
      setParseErrors(parsed.errors);
      setParsedRows(parsed.rows);
      if (parsed.rows.length) {
        setPreviewRows(await matchRows(selectedProvider, parsed.rows, {}, operation));
      } else {
        setPreviewRows([]);
      }
    } catch (caught) {
      setPreviewRows([]);
      setParsedRows([]);
      setParseErrors([]);
      setFileName('');
      setError(caught instanceof Error ? caught.message : lt('excelUnableReadFile', language));
    } finally {
      setLoading(false);
    }
  };

  const discardFile = () => {
    setFileName('');
    setParsedRows([]);
    setPreviewRows([]);
    setParseErrors([]);
    setSelections({});
    setSubmissionResult(undefined);
    setError('');
    setMessage('');
  };

  const updateSelection = (rowNumber: number, patch: OfferExcelRowSelection) => {
    if (!selectedProvider) return;
    const nextSelections = {
      ...selections,
      [rowNumber]: { ...selections[rowNumber], ...patch },
    };
    setSelections(nextSelections);
    setLoading(true);
    void matchRows(selectedProvider, parsedRows, nextSelections, operation)
      .then(setPreviewRows)
      .catch((caught) => setError(caught instanceof Error ? caught.message : lt('excelUnableUpdatePreview', language)))
      .finally(() => setLoading(false));
  };

  const changeOperation = (nextOperation: OfferExcelOperation) => {
    setOperation(nextOperation);
    setSubmissionResult(undefined);
    if (!selectedProvider || !parsedRows.length) return;
    setLoading(true);
    void matchRows(selectedProvider, parsedRows, selections, nextOperation)
      .then(setPreviewRows)
      .catch((caught) => setError(caught instanceof Error ? caught.message : (isArabic ? 'تعذر تحديث المعاينة.' : 'Unable to update the preview.')))
      .finally(() => setLoading(false));
  };

  const executeBulkImport = async () => {
    if (!selectedProvider) {
      setError(isArabic ? 'يرجى اختيار المورّد أولاً.' : 'Please select a provider first.');
      return;
    }

    const validRows = previewRows.filter((row) => row.valid && row.resolution !== 'skip' && Boolean(row.productId));
    if (!validRows.length) {
      setError(t('bulkImportNoValidatedRows', language));
      return;
    }

    const productIds = new Set<string>();
    const offers = validRows.map((row) => {
      const productId = row.productId as string;
      if (productIds.has(productId)) throw new Error(lt('excelDuplicateProductSubmit', language));
      productIds.add(productId);
      return {
        productId,
        consumerPrice: row.consumerPrice,
        discountPercentage: row.discountPercentage,
        stockQuantity: row.stockQuantity,
      };
    });

    setError('');
    setMessage('');
    setSubmissionResult(undefined);
    setSubmitting(true);
    try {
      const database = iocContainer.getDatabase();
      const result = operation === 'create'
        ? await database.bulkReplaceProviderOffers(selectedProvider.id, offers)
        : await database.bulkUpsertProviderOffers(selectedProvider.id, offers);
      setSubmissionResult(result);
      setMessage(lt('excelImportSuccessProvider', language, { provider: selectedProvider.name }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('bulkImportFailure', language));
    } finally {
      setSubmitting(false);
    }
  };

  const submitImport = () => {
    if (submitting) return;
    if (operation === 'create') {
      Alert.alert(
        t('bulkImportReplaceConfirmTitle', language),
        lt('excelReplaceConfirmMessage', language, { provider: selectedProvider?.name ?? lt('excelSelectedProviderFallback', language) }),
        [
          { text: t('cancel', language), style: 'cancel' },
          { text: t('bulkImportReplaceConfirmAction', language), style: 'destructive', onPress: () => { void executeBulkImport(); } },
        ],
      );
      return;
    }
    void executeBulkImport();
  };

  useEffect(() => {
    if (!initialProviderId || !supabase) return;
    let active = true;
    void supabase
      .from('providers')
      .select('id,name,provider_type,status')
      .eq('id', initialProviderId)
      .is('deleted_at', null)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        const provider: ProviderOption = {
          id: String(data.id),
          name: String(data.name ?? ''),
          providerType: String(data.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
          status: String(data.status) === 'inactive' ? 'inactive' : 'active',
        };
        setSelectedProvider(provider);
      });
    return () => { active = false; };
  }, [initialProviderId]);

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{t('excelOfferImport', language)}</Text>
        <View style={styles.headerSpace} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('providerRequired', language)}</Text>
        <SearchablePaginatedDropdown<ProviderOption>
          label={t('providerLabel', language)}
          placeholder={t('selectProvider', language)}
          searchPlaceholder={t('searchProviderByName', language)}
          emptyText={t('noMatchingProviders', language)}
          errorText={t('unableLoadProviders', language)}
          retryText={t('retry', language)}
          loadingText={t('loadingEllipsis', language)}
          selected={selectedProvider}
          getOptionTitle={(provider) => provider.name}
          getOptionDetails={(provider) => `${provider.providerType === 'store' ? t('store', language) : t('manufacturer', language)} • ${t(provider.status, language)}`}
          fetchPage={fetchProviderPage}
          onSelect={(provider) => { void handleProviderSelect(provider); }}
          disabled={Boolean(initialProviderId)}
          isArabic={isArabic}
        />

        <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={styles.actionButton} onPress={downloadTemplate}>
            <Ionicons name="download-outline" size={18} color="#FFFFFF" />
            <Text style={styles.actionText}>{t('excelDownloadTemplate', language)}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, styles.secondaryButton]} onPress={uploadFile} disabled={loading}>
            {loading ? <ActivityIndicator size="small" color="#208AEF" /> : <Ionicons name="cloud-upload-outline" size={18} color="#208AEF" />}
            <Text style={styles.secondaryText}>{t('excelChooseFile', language)}</Text>
          </TouchableOpacity>
          {fileName ? (
            <TouchableOpacity style={[styles.actionButton, styles.dangerButton]} onPress={discardFile}>
              <Ionicons name="trash-outline" size={18} color="#BE123C" />
              <Text style={styles.dangerText}>{t('excelDiscardFile', language)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={[styles.info, { textAlign, writingDirection: textDirection }]}>
          {t('excelStockHelp', language)}
        </Text>

        {message ? <Text style={[styles.success, { textAlign, writingDirection: textDirection }]}>{message}</Text> : null}
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
        {parseErrors.length ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{parseErrors.join('\n')}</Text> : null}

        {fileName ? (
          <Text style={[styles.info, { textAlign, writingDirection: textDirection }]}>{t('excelFileLabel', language)}: {fileName}</Text>
        ) : null}

        {previewRows.length ? (
          <>
            <View style={[styles.summary, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              {[
                { value: summary.total, label: t('excelTotal', language) },
                { value: summary.valid, label: t('excelValid', language) },
                { value: summary.invalid, label: t('excelInvalid', language) },
                { value: summary.newOffers, label: lt('excelNewOffersSummary', language) },
                { value: summary.existingOffers, label: lt('excelExistingOffersSummary', language) },
                { value: summary.unmatched, label: lt('excelUnmatchedSummary', language) },
                { value: summary.ambiguous, label: lt('excelAmbiguousSummary', language) },
                { value: summary.duplicates, label: lt('excelDuplicatesSummary', language) },
                { value: summary.skipped, label: t('reorderSkippedSummary', language) },
              ].map((item) => (
                <View key={item.label} style={styles.summaryCard}>
                  <Text style={styles.summaryValue}>{item.value}</Text>
                  <Text style={styles.summaryLabel}>{item.label}</Text>
                </View>
              ))}
            </View>

            {previewRows.map((row) => (
              <View key={row.rowNumber} style={[styles.rowCard, row.valid ? styles.validCard : styles.invalidCard]}>
                <View style={[styles.rowHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
                  <Text style={styles.rowNumber}>{t('excelRow', language)} {row.rowNumber}</Text>
                  <Text style={[styles.status, row.valid ? styles.validStatus : styles.invalidStatus]}>
                    {row.valid ? t('excelValid', language) : (row.matchStatus === 'skipped' ? t('reorderSkippedSummary', language) : t('excelInvalid', language))}
                  </Text>
                </View>
                <Text style={[styles.fieldLabel, { textAlign }]}>{lt('excelProductNameInFile', language)}</Text>
                <Text style={[styles.fieldValue, { textAlign }]}>{row.productName || '—'}</Text>
                <Text style={[styles.fieldLabel, { textAlign }]}>{t('strength', language)}</Text>
                <Text style={[styles.fieldValue, { textAlign }]}>{row.strength || '—'}</Text>
                {row.resolvedProductName ? (
                  <>
                    <Text style={[styles.fieldLabel, { textAlign }]}>{lt('excelMatchedCatalogProduct', language)}</Text>
                    <Text style={[styles.matchText, { textAlign }]}>{row.resolvedProductName}{row.resolvedStrength ? ` • ${row.resolvedStrength}` : ''}</Text>
                  </>
                ) : null}

                {row.candidates.length && row.matchStatus === 'ambiguous' ? (
                  <View style={styles.candidateSection}>
                    <Text style={[styles.fieldLabel, { textAlign }]}>{lt('excelSelectManualCandidate', language)}</Text>
                    {row.candidates.map((candidate) => {
                      const selected = selections[row.rowNumber]?.candidateId === candidate.id;
                      return (
                        <TouchableOpacity
                          key={candidate.id}
                          style={[styles.candidateButton, selected ? styles.candidateSelected : null]}
                          onPress={() => updateSelection(row.rowNumber, { candidateId: candidate.id })}
                        >
                          <Text style={[styles.fieldValue, { textAlign }]}>{isArabic && candidate.arabicName ? candidate.arabicName : candidate.name}</Text>
                          {candidate.strength ? <Text style={[styles.fieldLabel, { textAlign }]}>{t('strength', language)}: {candidate.strength}</Text> : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}

                {(row.duplicateInFile || row.duplicateResolvedProduct) ? (
                  <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                    <TouchableOpacity
                      style={[styles.actionButton, row.resolution === 'use' ? undefined : styles.secondaryButton]}
                      onPress={() => updateSelection(row.rowNumber, { resolution: 'use' })}
                    >
                      <Text style={row.resolution === 'use' ? styles.actionText : styles.secondaryText}>{t('reorderAddedSummary', language)}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionButton, row.resolution === 'skip' ? undefined : styles.secondaryButton]}
                      onPress={() => updateSelection(row.rowNumber, { resolution: 'skip' })}
                    >
                      <Text style={row.resolution === 'skip' ? styles.actionText : styles.secondaryText}>{t('reorderSkippedSummary', language)}</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                <Text style={[styles.fieldLabel, { textAlign }]}>{t('excelConsumerPrice', language)}</Text>
                <Text style={[styles.fieldValue, { textAlign }]}>{row.consumerPrice.toFixed(2)} EGP</Text>
                <Text style={[styles.fieldLabel, { textAlign }]}>{t('excelDiscount', language)}</Text>
                <Text style={[styles.fieldValue, { textAlign }]}>{row.discountPercentage}%</Text>
                <Text style={[styles.fieldLabel, { textAlign }]}>{t('excelStock', language)}</Text>
                <Text style={[styles.fieldValue, { textAlign }]}>{row.stockQuantity == null ? t('excelUnlimited', language) : String(row.stockQuantity)}</Text>
                {row.messages.map((messageText, index) => <Text key={`${row.rowNumber}-${index}`} style={[styles.message, { textAlign }]}>{messageText}</Text>)}
                {row.matchStatus === 'existing_offer' ? <Text style={[styles.matchText, { textAlign }]}>{t('excelExistingOffer', language)}</Text> : null}
                {row.matchStatus === 'new_offer' ? <Text style={[styles.matchText, { textAlign }]}>{t('excelNewOffer', language)}</Text> : null}
              </View>
            ))}
          </>
        ) : fileName ? (
          <View style={styles.emptyState}><Ionicons name="document-outline" size={42} color="#94A3B8" /><Text style={[styles.emptyText, { textAlign }]}>{t('excelNoPreviewRows', language)}</Text></View>
        ) : null}

        {previewRows.length ? (
          <TouchableOpacity
            style={[styles.submitButton, (submitting || !previewRows.some((row) => row.valid)) ? styles.disabledButton : null]}
            onPress={submitImport}
            disabled={submitting || !previewRows.some((row) => row.valid)}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.actionText}>
              {submitting
                ? t('bulkImportExecuting', language)
                : (operation === 'create'
                  ? t('bulkImportCreateSubmit', language)
                  : t('bulkImportAddSubmit', language))}
            </Text>
          </TouchableOpacity>
        ) : null}

        {submissionResult ? (
          <View style={styles.successCard}>
            <Text style={[styles.successTitle, { textAlign }]}>{t('bulkImportSuccessTitle', language)}</Text>
            <Text style={[styles.successDetail, { textAlign }]}> 
              {lt('excelImportResultSummary', language, { provider: selectedProvider?.name ?? lt('excelSelectedProviderFallback', language), inserted: submissionResult.inserted, updated: submissionResult.updated })}
            </Text>
            {operation === 'create' ? (
              <Text style={[styles.successDetail, { textAlign }]}> 
                {lt('excelImportCreateSummary', language, { deleted: submissionResult.deleted, retained: submissionResult.retained })}
              </Text>
            ) : null}
            <TouchableOpacity style={styles.secondaryActionButton} onPress={onSuccess}>
              <Text style={styles.secondaryText}>{t('bulkImportViewUpdatedOffers', language)}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
