import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import SearchablePaginatedDropdown from '../../components/searchable_paginated_dropdown';
import styles from './styles';

type ProviderOption = { id: string; name: string; providerType: 'store' | 'manufacturer'; status: 'active' | 'inactive' };
type ProductOption = { id: string; name: string; arabicName: string; dosage: string; strength: string; packageSize: string; barcode: string; description: string; uses: string; sourceId: string; sourceSlug: string; certification: string };

export default function AdminOfferFormLayout({ onBack, onSaved, preselectedProviderId }: { onBack: () => void; onSaved: (message: string) => void; preselectedProviderId?: string }) {
  const { language } = useAppState();
  const [selectedProvider, setSelectedProvider] = useState<ProviderOption | undefined>(undefined);
  const [selectedProduct, setSelectedProduct] = useState<ProductOption | undefined>(undefined);
  const [providerId, setProviderId] = useState(preselectedProviderId ?? '');
  const [productId, setProductId] = useState('');
  const [consumerPrice, setConsumerPrice] = useState('');
  const [discountPercentage, setDiscountPercentage] = useState('0');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [isAvailable, setIsAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [error, setError] = useState('');
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    if (!preselectedProviderId) return;
    let active = true;
    const loadProvider = async () => {
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error: queryError } = await supabase
          .from('providers')
          .select('id,name,provider_type,status')
          .eq('id', preselectedProviderId)
          .is('deleted_at', null)
          .maybeSingle();
        if (queryError) throw queryError;
        if (!active || !data) return;
        setSelectedProvider({ id: String(data.id), name: String(data.name ?? ''), providerType: String(data.provider_type) as 'store' | 'manufacturer', status: String(data.status) as 'active' | 'inactive' });
      } catch {
        if (active) setError(isArabic ? 'تعذر تحميل بيانات النموذج.' : 'Unable to load offer form data.');
      }
    };
    void loadProvider();
    return () => { active = false; };
  }, [preselectedProviderId, isArabic]);

  const pharmacistPrice = useMemo(() => {
    const price = Number(consumerPrice);
    const discount = Number(discountPercentage);
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) return null;
    return Math.round(price * (100 - discount) * 100) / 10000;
  }, [consumerPrice, discountPercentage]);

  const validate = () => {
    if (!providerId) return isArabic ? 'يرجى اختيار مورّد.' : 'Please select a provider.';
    if (!productId) return isArabic ? 'يرجى اختيار منتج.' : 'Please select a product.';
    const price = Number(consumerPrice);
    if (!consumerPrice.trim() || !Number.isFinite(price) || price < 0) return t('consumerPriceGreaterZero', language).replace('greater than zero', '0 or greater');
    const discount = Number(discountPercentage);
    if (!discountPercentage.trim() || !Number.isFinite(discount) || discount < 0 || discount > 100) return t('discountRangeValid', language);
    if (!/^\d+$/.test(stockQuantity.trim())) return isArabic ? 'كمية المخزون يجب أن تكون عدداً صحيحاً غير سالب.' : 'Stock quantity must be a non-negative integer.';
    if (selectedProvider?.status !== 'active' && isAvailable) return isArabic ? 'لا يمكن تفعيل عرض لمورّد غير نشط.' : 'An offer cannot be available while the provider is inactive.';
    return '';
  };

  const save = async () => {
    const validation = validate();
    if (validation) { setError(validation); return; }
    if (saving) return;
    setSaving(true); setError('');
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data: existing, error: existingError } = await supabase
        .from('product_offers')
        .select('provider_id,product_id')
        .eq('provider_id', providerId)
        .eq('product_id', productId)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existing) { setError(isArabic ? 'يوجد عرض بالفعل لهذا المورّد والمنتج.' : 'An offer already exists for this provider and product.'); setConfirmSave(false); return; }

      const { error: rpcError } = await supabase.rpc('create_offer', { p_input: {
        provider_id: providerId,
        product_id: productId,
        consumer_price: Number(consumerPrice),
        discount_percentage: Number(discountPercentage),
        stock_quantity: Number(stockQuantity),
        is_available: isAvailable,
      } });
      if (rpcError) throw rpcError;
      onSaved(isArabic ? 'تمت إضافة العرض بنجاح.' : 'Offer added successfully.');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      setError(message.includes('already exists') || message.includes('23505')
        ? (isArabic ? 'يوجد عرض بالفعل لهذا المورّد والمنتج.' : 'An offer already exists for this provider and product.')
        : (isArabic ? 'تعذر إنشاء العرض.' : 'Unable to create offer.'));
    } finally {
      setSaving(false); setConfirmSave(false);
    }
  };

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
      providerType: String(row.provider_type) as 'store' | 'manufacturer',
      status: String(row.status) as 'active' | 'inactive',
    }));
  };

  const fetchProductPage = async (offset: number, search: string): Promise<ProductOption[]> => {
    if (!supabase) throw new Error('Supabase is not configured.');
    let query = supabase
      .from('products')
      .select('id,name,arabic_name,dosage,strength,package_size,barcode,description,uses,source_id,source_slug,certification')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + 24);
    if (search) {
      const escaped = search.replace(/([%_])/g, '\\$1');
      query = query.or(`name.ilike.%${escaped}%,arabic_name.ilike.%${escaped}%,dosage.ilike.%${escaped}%,strength.ilike.%${escaped}%,package_size.ilike.%${escaped}%,barcode.ilike.%${escaped}%,source_id.ilike.%${escaped}%,source_slug.ilike.%${escaped}%`);
    }
    const { data, error: queryError } = await query;
    if (queryError) throw queryError;
    return (data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      arabicName: String(row.arabic_name ?? ''),
      dosage: String(row.dosage ?? ''),
      strength: String(row.strength ?? ''),
      packageSize: String(row.package_size ?? ''),
      barcode: String(row.barcode ?? ''),
      description: String(row.description ?? ''),
      uses: String(row.uses ?? ''),
      sourceId: String(row.source_id ?? ''),
      sourceSlug: String(row.source_slug ?? ''),
      certification: String(row.certification ?? ''),
    }));
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'إضافة عرض' : 'Add Offer'}</Text>
        <View style={styles.headerSpace} />
      </View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}

        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'المورّد *' : 'Provider *'}</Text>
        <SearchablePaginatedDropdown<ProviderOption>
          label={isArabic ? 'المورّد' : 'Provider'}
          placeholder={isArabic ? 'اختر مورداً' : 'Select a provider'}
          searchPlaceholder={isArabic ? 'البحث باسم المورّد' : 'Search provider by name'}
          emptyText={isArabic ? 'لا يوجد مورّدون مطابقة.' : 'No matching providers.'}
          errorText={isArabic ? 'تعذر تحميل المورّدين.' : 'Unable to load providers.'}
          retryText={t('retry', language)}
          loadingText={t('loadingEllipsis', language)}
          selected={selectedProvider}
          getOptionTitle={(provider) => provider.name}
          getOptionDetails={(provider) => `${provider.providerType === 'store' ? t('store', language) : t('manufacturer', language)} • ${t(provider.status, language)}`}
          fetchPage={fetchProviderPage}
          onSelect={(provider) => { setSelectedProvider(provider); setProviderId(provider.id); }}
          disabled={Boolean(preselectedProviderId)}
          isArabic={isArabic}
        />

        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'المنتج *' : 'Product *'}</Text>
        <SearchablePaginatedDropdown<ProductOption>
          label={isArabic ? 'المنتج' : 'Product'}
          placeholder={isArabic ? 'اختر منتجاً' : 'Select a product'}
          searchPlaceholder={isArabic ? 'البحث بالاسم أو الجرعة أو الباركود' : 'Search name, dosage or barcode'}
          emptyText={isArabic ? 'لا توجد منتجات مطابقة.' : 'No matching products.'}
          errorText={isArabic ? 'تعذر تحميل المنتجات.' : 'Unable to load products.'}
          retryText={t('retry', language)}
          loadingText={t('loadingEllipsis', language)}
          selected={selectedProduct}
          getOptionTitle={(product) => isArabic && product.arabicName ? product.arabicName : product.name}
          getOptionDetails={(product) => [
            !isArabic && product.arabicName ? product.arabicName : '',
            product.dosage ? `${isArabic ? 'الجرعة' : 'Dosage'}: ${product.dosage}` : '',
            product.strength ? `${isArabic ? 'القوة' : 'Strength'}: ${product.strength}` : '',
            product.packageSize ? `${isArabic ? 'حجم العبوة' : 'Package'}: ${product.packageSize}` : '',
            product.barcode ? `${isArabic ? 'الباركود' : 'Barcode'}: ${product.barcode}` : '',
            product.description ? `${isArabic ? 'الوصف' : 'Description'}: ${product.description}` : '',
            product.uses ? `${isArabic ? 'الاستخدامات' : 'Uses'}: ${product.uses}` : '',
            product.sourceId ? `${isArabic ? 'معرّف المصدر' : 'Source ID'}: ${product.sourceId}` : '',
            product.sourceSlug ? `${isArabic ? 'رمز المصدر' : 'Source slug'}: ${product.sourceSlug}` : '',
            product.certification ? `${isArabic ? 'الشهادة' : 'Certification'}: ${product.certification}` : '',
          ].filter(Boolean).join(' • ')}
          fetchPage={fetchProductPage}
          onSelect={(product) => { setSelectedProduct(product); setProductId(product.id); }}
          isArabic={isArabic}
        />

        <Field isArabic={isArabic} label={t('consumerPriceRequired', language)} value={consumerPrice} onChangeText={setConsumerPrice} numeric />
        <Field isArabic={isArabic} label={t('discountRequired', language)} value={discountPercentage} onChangeText={setDiscountPercentage} numeric />
        <Field isArabic={isArabic} label={t('stockQuantityRequired', language)} value={stockQuantity} onChangeText={setStockQuantity} numeric />

        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('availabilityRequired', language)}</Text>
        <View style={[styles.statusRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{([true, false] as const).map((option) => <TouchableOpacity key={String(option)} style={[styles.statusOption, isAvailable === option && styles.statusOptionActive]} onPress={() => setIsAvailable(option)}><Ionicons name={option ? 'checkmark-circle' : 'pause-circle'} size={18} color={isAvailable === option ? '#208AEF' : '#94A3B8'} /><Text style={[styles.statusText, isAvailable === option && styles.statusTextActive]}>{t(option ? 'active' : 'inactive', language)}</Text></TouchableOpacity>)}</View>

        {pharmacistPrice !== null ? <View style={styles.calculated}><Text style={[styles.calculatedLabel, { textAlign, writingDirection: textDirection }]}>{t('pharmacistPrice', language)}</Text><Text style={[styles.calculatedValue, { textAlign, writingDirection: textDirection }]}>{pharmacistPrice.toFixed(2)} {t('currencyEGP', language)}</Text></View> : null}

        <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={() => { const validation = validate(); if (validation) setError(validation); else setConfirmSave(true); }}><Text style={styles.saveText}>{saving ? t('saving', language) : (isArabic ? 'إضافة العرض' : 'Add Offer')}</Text></TouchableOpacity>
      </ScrollView>
      <Modal visible={confirmSave} transparent animationType="fade" onRequestClose={() => setConfirmSave(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign }]}>{isArabic ? 'إضافة هذا العرض؟' : 'Add this offer?'}</Text>{selectedProduct ? <Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{isArabic && selectedProduct.arabicName ? selectedProduct.arabicName : selectedProduct.name}</Text> : null}<View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmSave(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save} disabled={saving}><Text style={styles.confirmText}>{t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </KeyboardAvoidingView>
  );
}

function Field({ isArabic, label, value, onChangeText, numeric }: { isArabic: boolean; label: string; value: string; onChangeText: (value: string) => void; numeric?: boolean }) { const textDirection = isArabic ? 'rtl' : 'ltr'; const textAlign = isArabic ? 'right' : 'left'; return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} keyboardType={numeric ? 'decimal-pad' : 'default'} style={[styles.input, { textAlign, writingDirection: textDirection }]} /></View>; }
