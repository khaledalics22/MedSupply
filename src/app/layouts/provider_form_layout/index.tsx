import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function ProviderFormLayout({ providerId, onBack, onSaved }: { providerId?: string; onBack: () => void; onSaved: (message: string) => void }) {
  const { language } = useAppState();
  const [providerType, setProviderType] = useState<'store' | 'manufacturer'>('store');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [minimumOrderValue, setMinimumOrderValue] = useState('0.00');
  const [rating, setRating] = useState('');
  const [certification, setCertification] = useState('');
  const [loading, setLoading] = useState(Boolean(providerId));
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [error, setError] = useState('');
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    if (!providerId) { setLoading(false); return; }
    let active = true;
    const load = async () => {
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error: queryError } = await supabase.from('providers').select('*').eq('id', providerId).is('deleted_at', null).single();
        if (queryError) throw queryError;
        if (!active) return;
        setProviderType(String(data.provider_type) as 'store' | 'manufacturer');
        setName(String(data.name ?? '')); setPhone(String(data.phone ?? '')); setEmail(data.email == null ? '' : String(data.email));
        setContactPerson(String(data.contact_person ?? '')); setDescription(String(data.description ?? '')); setImageUrl(String(data.image_url ?? ''));
        setMinimumOrderValue(Number(data.minimum_order_value ?? 0).toFixed(2)); setRating(data.rating == null ? '' : String(data.rating)); setCertification(String(data.certification ?? ''));
      } catch {
        if (active) setError(isArabic ? 'تعذر تحميل المورّد.' : 'Unable to load provider.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [providerId, isArabic]);

  const validate = () => {
    if (!name.trim() || !phone.trim()) return isArabic ? 'يرجى إدخال الاسم ورقم الهاتف.' : 'Name and phone are required.';
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return t('invalidPhone', language);
    if (email.trim() && (!email.includes('@') || email.trim().length < 3)) return isArabic ? 'البريد الإلكتروني غير صالح.' : 'Email is invalid.';
    const minimum = Number(minimumOrderValue);
    if (!Number.isFinite(minimum) || minimum < 0) return t('minimumOrderValidNumber', language);
    if (providerType === 'store' && rating.trim()) { const value = Number(rating); if (!Number.isFinite(value) || value < 0 || value > 5) return isArabic ? 'التقييم يجب أن يكون بين 0 و 5.' : 'Rating must be from 0 to 5.'; }
    return '';
  };

  const save = async () => {
    const validation = validate();
    if (validation) { setError(validation); return; }
    if (saving) return;
    setSaving(true); setError('');
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      if (providerId) {
        const changes: Record<string, unknown> = {
          name: name.trim(), phone: phone.trim(), email: email.trim() || null, contact_person: contactPerson.trim() || null,
          description: description.trim() || null, image_url: imageUrl.trim() || null, minimum_order_value: Number(minimumOrderValue),
        };
        if (providerType === 'store') changes.rating = rating.trim() ? Number(rating) : null;
        if (providerType === 'manufacturer') changes.certification = certification.trim() || null;
        const { error: rpcError } = await supabase.rpc('update_provider', { p_provider_id: providerId, p_changes: changes });
        if (rpcError) throw rpcError;
        onSaved(isArabic ? 'تم تحديث المورّد بنجاح.' : 'Provider updated successfully.');
      } else {
        const input = {
          provider_type: providerType, name: name.trim(), phone: phone.trim(), email: email.trim() || null,
          contact_person: contactPerson.trim() || null, description: description.trim() || null, image_url: imageUrl.trim() || null,
          minimum_order_value: Number(minimumOrderValue), rating: providerType === 'store' && rating.trim() ? Number(rating) : null,
          certification: providerType === 'manufacturer' && certification.trim() ? certification.trim() : null,
        };
        const { error: rpcError } = await supabase.rpc('create_provider', { p_input: input });
        if (rpcError) throw rpcError;
        onSaved(isArabic ? 'تمت إضافة المورّد بنجاح.' : 'Provider added successfully.');
      }
    } catch {
      setError(isArabic ? 'تعذر حفظ المورّد.' : 'Unable to save provider.');
    } finally {
      setSaving(false); setConfirmSave(false);
    }
  };

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={[styles.loading, { textAlign }]}>{t('loadingEllipsis', language)}</Text></View>;

  return (
    <KeyboardAvoidingView style={[styles.container, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{providerId ? (isArabic ? 'تعديل المورّد' : 'Edit Provider') : (isArabic ? 'إضافة مورّد' : 'Add Provider')}</Text>
        <View style={styles.headerSpace} />
      </View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'نوع المورّد' : 'Provider Type'}</Text>
        <View style={[styles.typeRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['store', 'manufacturer'] as const).map((type) => <TouchableOpacity key={type} disabled={Boolean(providerId)} style={[styles.typeOption, providerType === type && styles.typeOptionActive]} onPress={() => setProviderType(type)}><Ionicons name={type === 'store' ? 'storefront-outline' : 'business-outline'} size={18} color={providerType === type ? '#208AEF' : '#94A3B8'} /><Text style={[styles.typeText, providerType === type && styles.typeTextActive]}>{type === 'store' ? t('store', language) : t('manufacturer', language)}</Text></TouchableOpacity>)}</View>
        <Field isArabic={isArabic} label={isArabic ? 'اسم المورّد *' : 'Provider Name *'} value={name} onChangeText={setName} />
        <Field isArabic={isArabic} label={t('phoneNumberRequired', language)} value={phone} onChangeText={setPhone} phone />
        <Field isArabic={isArabic} label={isArabic ? 'البريد الإلكتروني' : 'Email'} value={email} onChangeText={setEmail} />
        <Field isArabic={isArabic} label={t('contactPersonRequired', language)} value={contactPerson} onChangeText={setContactPerson} />
        <Field isArabic={isArabic} label={isArabic ? 'الوصف' : 'Description'} value={description} onChangeText={setDescription} multiline />
        <Field isArabic={isArabic} label={isArabic ? 'رابط الصورة' : 'Image URL'} value={imageUrl} onChangeText={setImageUrl} />
        <Field isArabic={isArabic} label={t('minimumOrderValueEGPRequired', language)} value={minimumOrderValue} onChangeText={setMinimumOrderValue} numeric />
        {providerType === 'store' ? <Field isArabic={isArabic} label={isArabic ? 'التقييم' : 'Rating'} value={rating} onChangeText={setRating} numeric /> : <Field isArabic={isArabic} label={isArabic ? 'الشهادة' : 'Certification'} value={certification} onChangeText={setCertification} />}
        <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={() => { const validation = validate(); if (validation) setError(validation); else setConfirmSave(true); }}><Text style={styles.saveText}>{saving ? t('saving', language) : providerId ? t('saveChanges', language) : (isArabic ? 'إضافة المورّد' : 'Add Provider')}</Text></TouchableOpacity>
      </ScrollView>
      <Modal visible={confirmSave} transparent animationType="fade" onRequestClose={() => setConfirmSave(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign }]}>{providerId ? (isArabic ? 'حفظ تغييرات المورّد؟' : 'Save provider changes?') : (isArabic ? 'إضافة المورّد؟' : 'Add provider?')}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmSave(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save} disabled={saving}><Text style={styles.confirmText}>{t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </KeyboardAvoidingView>
  );
}

function Field({ isArabic, label, value, onChangeText, multiline, phone, numeric }: { isArabic: boolean; label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; phone?: boolean; numeric?: boolean }) { const textDirection = isArabic ? 'rtl' : 'ltr'; const textAlign = isArabic ? 'right' : 'left'; return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} style={[styles.input, multiline && styles.textArea, { textAlign, writingDirection: textDirection }]} multiline={multiline} keyboardType={phone ? 'phone-pad' : numeric ? 'decimal-pad' : 'default'} /></View>; }
