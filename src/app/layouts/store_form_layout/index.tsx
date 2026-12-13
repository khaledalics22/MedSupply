import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { Store, StoreInput, StoreStatus, DeliveryCoverage } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { uploadSelectedImageAsync } from '../../models/image_storage';
import styles from './styles';
import DeliveryCoverageSection from '../../components/delivery_coverage_section';
import LocalImagePicker from '../../components/local_image_picker';

export default function StoreFormLayout({ storeId, onBack, onSaved }: { storeId?: string; onBack: () => void; onSaved: (message: string) => void }) {
  const { language } = useAppState();
  const { user } = useAuthState();
  const [store, setStore] = useState<Store | undefined>(undefined);
  const [name, setName] = useState(store?.name ?? '');
  const [contactPerson, setContactPerson] = useState(store?.contactPerson ?? '');
  const [phone, setPhone] = useState(store?.phone ?? '');
  const [address, setAddress] = useState(store?.address ?? '');
  const [description, setDescription] = useState(store?.description ?? '');
  const [image, setImage] = useState(store?.image ?? '');
  const [status, setStatus] = useState<StoreStatus>(store?.status ?? 'active');
  const [minimumOrderValue, setMinimumOrderValue] = useState(store?.minimumOrderValue?.toFixed(2) ?? '0.00');
  const [deliveryCoverage, setDeliveryCoverage] = useState<DeliveryCoverage[]>([]);
  const [error, setError] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    if (!storeId) { setLoading(false); return; }
    let active = true;
    iocContainer.getDatabase().getStoreByIdAsync(storeId)
      .then(async (item) => {
        if (!active) return;
        setStore(item); setName(item?.name ?? ''); setContactPerson(item?.contactPerson ?? ''); setPhone(item?.phone ?? ''); setAddress(item?.address ?? ''); setDescription(item?.description ?? ''); setImage(item?.image ?? ''); setStatus(item?.status ?? 'active'); setMinimumOrderValue(item?.minimumOrderValue?.toFixed(2) ?? '0.00');
        if (item) setDeliveryCoverage(await iocContainer.getDatabase().getStoreDeliveryCoverageAsync(item.id));
      })
      .catch(() => { if (active) setError(t('unableLoadStoreFallback', language)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [storeId, language]);

  const validate = () => {
    if (!name.trim() || !contactPerson.trim() || !phone.trim() || !address.trim()) return t('completeRequiredFields', language);
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return t('invalidPhone', language);
    const minimum = Number(minimumOrderValue);
    if (!minimumOrderValue.trim() || !Number.isFinite(minimum)) return t('minimumOrderValidNumber', language);
    if (minimum < 0) return t('minimumOrderNonNegative', language);
    if (deliveryCoverage.length === 0) return t('deliveryCoverageRequired', language);
    return '';
  };

  const save = async () => {
    const validation = validate();
    if (validation) { setError(validation); return; }
    if (saving) return;
    setSaving(true); setError('');
    const remoteImage = user?.id
      ? await uploadSelectedImageAsync(image, 'providers', user.id)
      : '';
    const input: StoreInput = { name, contactPerson, phone, address, description, image: remoteImage, status, minimumOrderValue: Number(minimumOrderValue), deliveryCoverage };
    try {
      if (store) await iocContainer.getDatabase().updateStoreAsync(store.id, input);
      else await iocContainer.getDatabase().addStoreAsync(input);
      setConfirmSave(false);
      onSaved(store ? t('storeUpdatedSuccess', language) : t('storeAddedSuccess', language));
    } catch {
      setError(t('unableSaveStore', language)); setConfirmSave(false);
    } finally { setSaving(false); }
  };

  if (loading) {
    return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('loadingStore', language)}</Text></View></View>;
  }

  return (
    <KeyboardAvoidingView style={[styles.container, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{store ? t('editStore', language) : t('addStore', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
        <Field language={language} label={t('storeNameRequired', language)} value={name} onChangeText={(value) => { setName(value); setError(''); }} placeholder={t('storeNamePlaceholder', language)} />
        <Field language={language} label={t('contactPersonRequired', language)} value={contactPerson} onChangeText={(value) => { setContactPerson(value); setError(''); }} placeholder={t('fullNamePlaceholder', language)} />
        <Field language={language} label={t('phoneNumberRequired', language)} value={phone} onChangeText={(value) => { setPhone(value); setError(''); }} placeholder="+20 100 000 0000" keyboardType="phone-pad" />
        <Field language={language} label={t('addressRequired', language)} value={address} onChangeText={(value) => { setAddress(value); setError(''); }} placeholder={t('storeAddressPlaceholder', language)} multiline />
        <Field language={language} label={t('descriptionOptional', language)} value={description} onChangeText={setDescription} placeholder={t('optionalDescription', language)} multiline />
        <LocalImagePicker language={language} label={t('storeImageUrl', language)} value={image} onChange={setImage} />
        <Field language={language} label={t('minimumOrderValueRequired', language)} value={minimumOrderValue} onChangeText={(value) => { setMinimumOrderValue(value); setError(''); }} placeholder="0.00" keyboardType="decimal-pad" />
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('statusRequired', language)}</Text>
        <View style={[styles.statusRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['active', 'inactive'] as StoreStatus[]).map((option) => <TouchableOpacity key={option} style={[styles.statusOption, status === option && styles.statusOptionActive]} onPress={() => setStatus(option)}><Ionicons name={option === 'active' ? 'checkmark-circle' : 'pause-circle'} size={18} color={status === option ? '#208AEF' : '#94A3B8'} /><Text style={[styles.statusText, status === option && styles.statusTextActive]}>{t(option, language)}</Text></TouchableOpacity>)}</View>
        <DeliveryCoverageSection language={language} value={deliveryCoverage} onChange={(coverage) => { setDeliveryCoverage(coverage); setError(''); }} />
        <TouchableOpacity style={styles.saveButton} onPress={() => { if (!validate()) setConfirmSave(true); else setError(validate()); }}><Text style={styles.saveText}>{store ? t('saveChanges', language) : t('addStore', language)}</Text></TouchableOpacity>
      </ScrollView>
      <Modal visible={confirmSave} transparent animationType="fade" onRequestClose={() => setConfirmSave(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{store ? t('saveStoreChangesQuestion', language) : t('addStoreQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('saveStoreConfirm', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmSave(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save} disabled={saving}><Text style={styles.confirmText}>{saving ? t('saving', language) : t('confirm', language)}</Text></TouchableOpacity></View></View></View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Field({ language, label, value, onChangeText, placeholder, multiline, keyboardType }: { language: 'en' | 'ar'; label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; keyboardType?: 'phone-pad' | 'decimal-pad' }) {
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} style={[styles.input, multiline && styles.textArea, { textAlign, writingDirection: textDirection }]} multiline={multiline} keyboardType={keyboardType} /></View>;
}
