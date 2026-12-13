import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { Product, ProductInput, ProducerType } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { calculatePharmacistPrice, normalizeProductDosage, normalizeProductName } from '../../models/database';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { uploadSelectedImageAsync } from '../../models/image_storage';
import styles from './styles';
import LocalImagePicker from '../../components/local_image_picker';

export default function ProductFormLayout({ providerType, providerId, product, onBack, onSaved }: { providerType: ProducerType; providerId: string; product?: Product; onBack: () => void; onSaved: (message: string) => void }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const database = iocContainer.getDatabase();
  const { user } = useAuthState();
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [specialtiesLoading, setSpecialtiesLoading] = useState(true);
  const [name, setName] = useState(product?.name ?? '');
  const [dosage, setDosage] = useState(product?.dosage ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [specialtyId, setSpecialtyId] = useState(product?.specialtyId ?? specialties[0]?.id ?? 'general');
  const [consumerPrice, setConsumerPrice] = useState(product ? String(product.consumerPrice) : '');
  const [discount, setDiscount] = useState(product ? String(product.discountPercentage) : '0');
  const [stock, setStock] = useState(product ? String(product.stockQuantity) : '');
  const [image, setImage] = useState(product?.image ?? '');
  const [expiryDate, setExpiryDate] = useState(product?.expiryDate ?? '');
  const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [providerProducts, setProviderProducts] = useState<Product[]>([]);

  useEffect(() => {
    let active = true;
    const load = providerType === 'store' ? iocContainer.getDatabase().getProductsByStoreAsync(providerId) : iocContainer.getDatabase().getProductsByManufacturerAsync(providerId);
    load.then((items) => { if (active) setProviderProducts(items); }).catch(() => { if (active) setError(t('unableLoadProviderProducts', language)); });
    return () => { active = false; };
  }, [providerType, providerId, language]);

  useEffect(() => {
    let active = true;
    database.getSpecialtiesAsync().then((items) => { if (!active) return; setSpecialties(items); if (!product?.specialtyId && items.length > 0) setSpecialtyId(items[0].legacyId ?? items[0].id); }).catch(() => { if (active) setError(t('unableLoadSpecialtiesFallback', language)); }).finally(() => { if (active) setSpecialtiesLoading(false); });
    return () => { active = false; };
  }, [database, product, language]);

  const price = calculatePharmacistPrice(Number(consumerPrice) || 0, Number(discount) || 0);
  const suggestions = useMemo(() => {
    const query = normalizeProductName(name); if (!query) return []; return providerProducts.filter((item) => normalizeProductName(item.name).includes(query) || query.includes(normalizeProductName(item.name))).slice(0, 6);
  }, [name, providerProducts]);

  const validate = () => {
    if (specialtiesLoading) return t('specialtiesStillLoading', language);
    if (specialties.length === 0) return t('noSpecialtiesAvailableCreate', language);
    if (!specialtyId) return t('selectCategory', language);
    if (!name.trim() || !dosage.trim() || !stock.trim() || !consumerPrice.trim()) return t('completeProductRequiredFields', language);
    const consumer = Number(consumerPrice); const discountValue = Number(discount); const stockValue = Number(stock);
    if (!Number.isFinite(consumer) || consumer <= 0) return t('consumerPriceGreaterZero', language);
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100) return t('discountRangeValid', language);
    if (!Number.isInteger(stockValue) || stockValue < 0) return t('stockWholeNumber', language);
    return '';
  };

  const save = async () => {
    const validation = validate(); if (validation) { setError(validation); return; } if (saving) return;
    const remoteImage = user?.id
      ? await uploadSelectedImageAsync(image, 'products', user.id)
      : '';
    const input: ProductInput = { name, dosage, description, specialtyId, consumerPrice: Number(consumerPrice), discountPercentage: Number(discount), stockQuantity: Number(stock), image: remoteImage, expiryDate, isAvailable };
    setSaving(true); setError('');
    try {
      if (product) await iocContainer.getDatabase().updateProviderProductAsync(product.id, input);
      else await iocContainer.getDatabase().addProviderProductAsync(providerType, providerId, input);
      setConfirm(false); onSaved(product ? t('productUpdatedSuccess', language) : t('productAddedSuccess', language));
    } catch { setConfirm(false); setError(t('unableSaveProductFallback', language)); } finally { setSaving(false); }
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{product ? t('editProduct', language) : t('addProduct', language)}</Text><View style={styles.space} /></View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
        <Field language={language} label={t('productNameRequired', language)} value={name} onChangeText={(value) => { setName(value); setError(''); }} placeholder={t('panadolExample', language)} />
        {suggestions.length > 0 ? <View style={styles.suggestions}><Text style={[styles.suggestionTitle, { textAlign, writingDirection: textDirection }]}>{t('similarExistingProducts', language)}</Text>{suggestions.map((item) => { const exact = normalizeProductName(item.name) === normalizeProductName(name) && normalizeProductDosage(item.dosage ?? '') === normalizeProductDosage(dosage); return <View key={item.id} style={styles.suggestionRow}><Text style={[styles.suggestionName, { textAlign, writingDirection: textDirection }]}>{item.name}</Text><Text style={[styles.suggestionMeta, exact && styles.exactMeta, { textAlign, writingDirection: textDirection }]}>{item.dosage ?? t('noDosage', language)}{exact ? ` • ${t('exactDuplicate', language)}` : ''}</Text></View>; })}</View> : null}
        <Field language={language} label={t('dosageRequired', language)} value={dosage} onChangeText={(value) => { setDosage(value); setError(''); }} placeholder={t('dosageExample', language)} />
        <Field language={language} label={t('description', language)} value={description} onChangeText={setDescription} placeholder={t('optionalDescription', language)} multiline />
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('categoryRequired', language)}</Text>
        {specialtiesLoading ? <Text style={[styles.categoryText, { textAlign, writingDirection: textDirection }]}>{t('loadingSpecialties', language)}</Text> : specialties.length === 0 ? <Text style={[styles.categoryText, { textAlign, writingDirection: textDirection }]}>{t('noSpecialtiesAvailable', language)}</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>{specialties.map((item) => { const selectionId = item.legacyId ?? item.id; return <TouchableOpacity key={item.id} style={[styles.category, (specialtyId === item.id || specialtyId === selectionId) && styles.categoryActive]} onPress={() => setSpecialtyId(selectionId)}><Text style={[styles.categoryText, (specialtyId === item.id || specialtyId === selectionId) && styles.categoryTextActive, { textAlign, writingDirection: textDirection }]}>{item.name}</Text></TouchableOpacity>; })}</ScrollView>
        <View style={[styles.priceRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Field language={language} label={t('consumerPriceRequired', language)} value={consumerPrice} onChangeText={setConsumerPrice} placeholder="100" numeric /><Field language={language} label={t('discountRequired', language)} value={discount} onChangeText={setDiscount} placeholder="20" numeric /></View>
        <View style={styles.calculated}><Text style={[styles.calculatedLabel, { textAlign, writingDirection: textDirection }]}>{t('pharmacistPrice', language)}</Text><Text style={[styles.calculatedValue, { textAlign, writingDirection: textDirection }]}>{price.toFixed(2)} {t('currencyEGP', language)}</Text></View>
        <Field language={language} label={t('stockQuantityRequired', language)} value={stock} onChangeText={setStock} placeholder="0" numeric />
        <LocalImagePicker language={language} label={t('productImageUrl', language)} value={image} onChange={setImage} />
        <Field language={language} label={t('expiryDate', language)} value={expiryDate} onChangeText={setExpiryDate} placeholder="YYYY-MM-DD" />
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('availabilityRequired', language)}</Text>
        <View style={[styles.statusRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{([true, false] as boolean[]).map((option) => <TouchableOpacity key={String(option)} style={[styles.statusOption, isAvailable === option && styles.statusOptionActive]} onPress={() => setIsAvailable(option)}><Ionicons name={option ? 'checkmark-circle' : 'pause-circle'} size={18} color={isAvailable === option ? '#208AEF' : '#94A3B8'} /><Text style={[styles.statusText, isAvailable === option && styles.statusTextActive, { textAlign, writingDirection: textDirection }]}>{t(option ? 'active' : 'inactive', language)}</Text></TouchableOpacity>)}</View>
        <TouchableOpacity style={styles.saveButton} onPress={() => { const validation = validate(); if (validation) setError(validation); else setConfirm(true); }} disabled={saving}><Text style={[styles.saveText, { textAlign, writingDirection: textDirection }]}>{saving ? t('saving', language) : product ? t('saveChanges', language) : t('addProduct', language)}</Text></TouchableOpacity>
      </ScrollView>
      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{product ? t('saveProductChangesQuestion', language) : t('addProductQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('confirmProviderProduct', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirm(false)}><Text style={[styles.cancelText, { textAlign, writingDirection: textDirection }]}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save}><Text style={[styles.confirmText, { textAlign, writingDirection: textDirection }]}>{t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </KeyboardAvoidingView>
  );
}

function Field({ language, label, value, onChangeText, placeholder, multiline, numeric }: { language: 'en' | 'ar'; label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; numeric?: boolean }) { const textDirection = language === 'ar' ? 'rtl' : 'ltr'; const textAlign = language === 'ar' ? 'right' : 'left'; return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#94A3B8" style={[styles.input, multiline && styles.textArea, { textAlign, writingDirection: textDirection }]} multiline={multiline} keyboardType={numeric ? 'decimal-pad' : 'default'} /></View>; }
