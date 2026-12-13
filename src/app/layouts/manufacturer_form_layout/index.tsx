import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { Factory, ManufacturerInput, ManufacturerStatus, DeliveryCoverage } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { uploadSelectedImageAsync } from '../../models/image_storage';
import styles from './styles';
import DeliveryCoverageSection from '../../components/delivery_coverage_section';
import LocalImagePicker from '../../components/local_image_picker';

export default function ManufacturerFormLayout({ factoryId, onBack, onSaved }: { factoryId?: string; onBack: () => void; onSaved: (message: string) => void }) {
  const { language } = useAppState();
  const { user } = useAuthState();
  const [factory, setFactory] = useState<Factory | undefined>(undefined);
  const [loading, setLoading] = useState(Boolean(factoryId));
  const [name, setName] = useState(factory?.name ?? '');
  const [contactPerson, setContactPerson] = useState(factory?.contactPerson ?? '');
  const [phone, setPhone] = useState(factory?.phone ?? '');
  const [address, setAddress] = useState(typeof factory?.location === 'string' ? factory.location : factory?.address ?? '');
  const [description, setDescription] = useState(factory?.description ?? '');
  const [image, setImage] = useState(factory?.image ?? '');
  const [status, setStatus] = useState<ManufacturerStatus>(factory?.status ?? 'active');
  const [error, setError] = useState('');
  const [confirmSave, setConfirmSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [minimumOrderValue, setMinimumOrderValue] = useState(factory?.minimumOrderValue?.toFixed(2) ?? '0.00');
  const [deliveryCoverage, setDeliveryCoverage] = useState<DeliveryCoverage[]>([]);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    if (!factoryId) { setLoading(false); return; }
    let active = true;
    iocContainer.getDatabase().getFactoryByIdAsync(factoryId)
      .then(async (item) => {
        if (!active) return;
        setFactory(item); setName(item?.name ?? ''); setContactPerson(item?.contactPerson ?? ''); setPhone(item?.phone ?? '');
        setAddress(typeof item?.location === 'string' ? item.location : item?.address ?? ''); setDescription(item?.description ?? ''); setImage(item?.image ?? '');
        setStatus(item?.status ?? 'active'); setMinimumOrderValue(item?.minimumOrderValue?.toFixed(2) ?? '0.00');
        if (item) setDeliveryCoverage(await iocContainer.getDatabase().getManufacturerDeliveryCoverageAsync(item.id));
      })
      .catch(() => { if (active) setError(t('unableLoadManufacturerFallback', language)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [factoryId, language]);

  const validate = () => {
    if (!name.trim() || !contactPerson.trim() || !phone.trim() || !address.trim()) return t('completeRequiredFields', language);
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return t('validPhoneNumber', language);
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
    const input: ManufacturerInput = { name, contactPerson, phone, address, description, image: remoteImage, status, minimumOrderValue: Number(minimumOrderValue), deliveryCoverage };
    try {
      if (factory) await iocContainer.getDatabase().updateFactoryAsync(factory.id, input);
      else await iocContainer.getDatabase().addFactoryAsync(input);
      setConfirmSave(false);
      onSaved(factory ? t('manufacturerUpdatedSuccess', language) : t('manufacturerAddedSuccess', language));
    } catch {
      setError(t('unableSaveManufacturerFallback', language)); setConfirmSave(false);
    } finally { setSaving(false); }
  };

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('loadingManufacturer', language)}</Text></View></View>;

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{factory ? t('editManufacturer', language) : t('addManufacturer', language)}</Text><View style={styles.space} /></View>
      <KeyboardAvoidingView style={styles.form} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
          <Field language={language} label={t('manufacturerNameRequired', language)} value={name} onChangeText={setName} placeholder={t('manufacturerNameRequired', language).replace(' *', '')} />
          <Field language={language} label={t('phoneNumberRequired', language)} value={contactPerson} onChangeText={setContactPerson} placeholder={t('fullNamePlaceholder', language)} />
          <Field language={language} label={t('phoneNumberRequired', language)} value={phone} onChangeText={setPhone} placeholder={t('phoneExample', language)} phone />
          <Field language={language} label={t('addressRequired', language)} value={address} onChangeText={setAddress} placeholder={t('manufacturerAddress', language)} multiline />
          <Field language={language} label={t('description', language)} value={description} onChangeText={setDescription} placeholder={t('optionalDescription', language)} multiline />
          <LocalImagePicker language={language} label={t('logoImageUrl', language)} value={image} onChange={setImage} />
          <Field language={language} label={t('minimumOrderValueEGPRequired', language)} value={minimumOrderValue} onChangeText={setMinimumOrderValue} placeholder="0.00" numeric />
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('statusRequired', language)}</Text>
          <View style={[styles.statusRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['active', 'inactive'] as ManufacturerStatus[]).map((option) => <TouchableOpacity key={option} style={[styles.statusOption, status === option && styles.statusOptionActive]} onPress={() => setStatus(option)}><Ionicons name={option === 'active' ? 'checkmark-circle' : 'pause-circle'} size={18} color={status === option ? '#208AEF' : '#94A3B8'} /><Text style={[styles.statusText, status === option && styles.statusTextActive, { textAlign, writingDirection: textDirection }]}>{t(option, language)}</Text></TouchableOpacity>)}</View>
          <DeliveryCoverageSection language={language} value={deliveryCoverage} onChange={(coverage) => { setDeliveryCoverage(coverage); setError(''); }} />
          <TouchableOpacity style={styles.saveButton} onPress={() => { const validation = validate(); if (validation) setError(validation); else setConfirmSave(true); }} disabled={saving}><Text style={[styles.saveText, { textAlign, writingDirection: textDirection }]}>{saving ? t('saving', language) : factory ? t('saveChanges', language) : t('addManufacturer', language)}</Text></TouchableOpacity>
        </ScrollView>
        <Modal visible={confirmSave} transparent animationType="fade" onRequestClose={() => setConfirmSave(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{factory ? t('saveManufacturerChangesQuestion', language) : t('addManufacturerQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('confirmManufacturerSave', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmSave(false)}><Text style={[styles.cancelText, { textAlign, writingDirection: textDirection }]}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save}><Text style={[styles.confirmText, { textAlign, writingDirection: textDirection }]}>{t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ language, label, value, onChangeText, placeholder, multiline, phone, numeric }: { language: 'en' | 'ar'; label: string; value: string; onChangeText: (value: string) => void; placeholder: string; multiline?: boolean; phone?: boolean; numeric?: boolean }) { const textDirection = language === 'ar' ? 'rtl' : 'ltr'; const textAlign = language === 'ar' ? 'right' : 'left'; return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#94A3B8" style={[styles.input, multiline && styles.textArea, { textAlign, writingDirection: textDirection }]} multiline={multiline} keyboardType={phone ? 'phone-pad' : numeric ? 'decimal-pad' : 'default'} /></View>; }
