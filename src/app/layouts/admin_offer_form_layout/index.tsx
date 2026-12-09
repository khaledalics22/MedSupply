import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

type ProviderOption = { id: string; name: string; providerType: 'store' | 'manufacturer'; status: 'active' | 'inactive' };
type ProductOption = { id: string; name: string; arabicName: string; dosage: string };

export default function AdminOfferFormLayout({ onBack, onSaved, preselectedProviderId }: { onBack: () => void; onSaved: (message: string) => void; preselectedProviderId?: string }) {
  const { language } = useAppState();
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [providerId, setProviderId] = useState(preselectedProviderId ?? '');
  const [productId, setProductId] = useState('');
  const [consumerPrice, setConsumerPrice] = useState('');
  const [discountPercentage, setDiscountPercentage] = useState('0');
  const [stockQuantity, setStockQuantity] = useState('0');
  const [isAvailable, setIsAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [error, setError] = useState('');
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const [providerResult, productResult] = await Promise.all([
          supabase.from('providers').select('id,name,provider_type,status').is('deleted_at', null).order('name', { ascending: true }).limit(1000),
          supabase.from('products').select('id,name,arabic_name,dosage').order('name', { ascending: true }).limit(1000),
        ]);
        if (providerResult.error) throw providerResult.error;
        if (productResult.error) throw productResult.error;
        if (!active) return;
        setProviders((providerResult.data ?? []).map((row) => ({ id: String(row.id), name: String(row.name ?? ''), providerType: String(row.provider_type) as 'store' | 'manufacturer', status: String(row.status) as 'active' | 'inactive' })));
        setProducts((productResult.data ?? []).map((row) => ({ id: String(row.id), name: String(row.name ?? ''), arabicName: String(row.arabic_name ?? ''), dosage: String(row.dosage ?? '') })));
      } catch {
        if (active) setError(isArabic ? 'تعذر تحميل بيانات النموذج.' : 'Unable to load offer form data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [isArabic]);

  const selectedProvider = useMemo(() => providers.find((provider) => provider.id === providerId), [providers, providerId]);
  const selectedProduct = useMemo(() => products.find((product) => product.id === productId), [products, productId]);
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

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={[styles.loading, { textAlign }]}>{t('loadingEllipsis', language)}</Text></View>;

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
        {preselectedProviderId ? (
          <View style={styles.selectedBox}><Text style={[styles.optionName, { textAlign, writingDirection: textDirection }]}>{selectedProvider?.name ?? ''}</Text>{selectedProvider ? <Text style={[styles.optionMeta, { textAlign, writingDirection: textDirection }]}>{selectedProvider.providerType === 'store' ? t('store', language) : t('manufacturer', language)} • {t(selectedProvider.status, language)}</Text> : null}</View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.optionList} contentContainerStyle={{ gap: 8 }}>{providers.map((provider) => <TouchableOpacity key={provider.id} style={[styles.option, providerId === provider.id && styles.optionActive]} onPress={() => setProviderId(provider.id)}><Text style={[styles.optionName, providerId === provider.id && styles.optionNameActive, { writingDirection: textDirection }]}>{provider.name}</Text><Text style={[styles.optionMeta, { writingDirection: textDirection }]}>{provider.providerType === 'store' ? t('store', language) : t('manufacturer', language)} • {t(provider.status, language)}</Text></TouchableOpacity>)}</ScrollView>
        )}

        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'المنتج *' : 'Product *'}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.optionList} contentContainerStyle={{ gap: 8 }}>{products.map((product) => <TouchableOpacity key={product.id} style={[styles.option, productId === product.id && styles.optionActive]} onPress={() => setProductId(product.id)}><Text style={[styles.optionName, productId === product.id && styles.optionNameActive, { writingDirection: textDirection }]}>{isArabic && product.arabicName ? product.arabicName : product.name}</Text>{product.dosage ? <Text style={[styles.optionMeta, { writingDirection: textDirection }]}>{product.dosage}</Text> : null}</TouchableOpacity>)}</ScrollView>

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
