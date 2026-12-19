import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import DeliveryCoverageSection from '../../components/delivery_coverage_section';
import LocalImagePicker from '../../components/local_image_picker';
import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { iocContainer } from '../../models/ioc_container';
import { uploadSelectedImageAsync } from '../../models/image_storage';
import type { DeliveryCoverage } from '../../models/data_types';
import styles from './styles';
import { lt } from '../../utils/localization';

export default function ProviderFormLayout({ providerId, onBack, onSaved }: { providerId?: string; onBack: () => void; onSaved: (message: string) => void }) {
  const { language } = useAppState();
  const { user } = useAuthState();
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
  const [deliveryCoverage, setDeliveryCoverage] = useState<DeliveryCoverage[]>([]);
  const [loading, setLoading] = useState(Boolean(providerId));
  const [saving, setSaving] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [error, setError] = useState('');
  const [coverageLoading, setCoverageLoading] = useState(false);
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
        setCoverageLoading(true);
        const coverage = String(data.provider_type) === 'store'
          ? await iocContainer.getDatabase().getStoreDeliveryCoverageAsync(providerId)
          : await iocContainer.getDatabase().getManufacturerDeliveryCoverageAsync(providerId);
        if (!active) return;
        setDeliveryCoverage(coverage);
      } catch {
        if (active) setError(lt('unableLoadProvider', language));
      } finally {
        if (active) { setCoverageLoading(false); setLoading(false); }
      }
    };
    void load();
    return () => { active = false; };
  }, [providerId, isArabic]);

  const validate = () => {
    if (!name.trim() || !phone.trim()) return lt('providerNamePhoneRequired', language);
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return t('invalidPhone', language);
    if (email.trim() && (!email.includes('@') || email.trim().length < 3)) return lt('providerEmailInvalid', language);
    const minimum = Number(minimumOrderValue);
    if (!Number.isFinite(minimum) || minimum < 0) return t('minimumOrderValidNumber', language);
    if (providerType === 'store' && rating.trim()) { const value = Number(rating); if (!Number.isFinite(value) || value < 0 || value > 5) return lt('providerRatingRange', language); }
    if (coverageLoading) return lt('deliveryCoverageStillLoading', language);
    if (deliveryCoverage.length === 0) return t('deliveryCoverageRequired', language);
    return '';
  };

  const save = async () => {
    const validation = validate();
    if (validation) { setError(validation); return; }
    if (saving) return;
    setSaving(true); setError('');
    try {
      const remoteImage = user?.id
        ? await uploadSelectedImageAsync(imageUrl, 'providers', user.id)
        : '';
      if (!supabase) throw new Error('Supabase is not configured.');
      if (providerId) {
        const changes: Record<string, unknown> = {
          name: name.trim(), phone: phone.trim(), email: email.trim() || null, contact_person: contactPerson.trim() || null,
          description: description.trim() || null, image_url: remoteImage || null, minimum_order_value: Number(minimumOrderValue),
        };
        if (providerType === 'store') changes.rating = rating.trim() ? Number(rating) : null;
        if (providerType === 'manufacturer') changes.certification = certification.trim() || null;
        const { error: rpcError } = await supabase.rpc('update_provider', { p_provider_id: providerId, p_changes: changes });
        if (rpcError) throw rpcError;
        const coveragePayload = deliveryCoverage.map((item) => ({
          governorate_id: item.governorateId,
          city_id: item.cityId ?? null,
          area_id: item.areaId ?? null,
        }));
        const { error: coverageError } = await supabase.rpc('replace_provider_delivery_areas', {
          p_provider_id: providerId,
          p_areas: coveragePayload,
        });
        if (coverageError) throw coverageError;
        onSaved(lt('providerUpdatedSuccess', language));
      } else {
        const input = {
          provider_type: providerType, name: name.trim(), phone: phone.trim(), email: email.trim() || null,
          contact_person: contactPerson.trim() || null, description: description.trim() || null, image_url: remoteImage || null,
          minimum_order_value: Number(minimumOrderValue), rating: providerType === 'store' && rating.trim() ? Number(rating) : null,
          certification: providerType === 'manufacturer' && certification.trim() ? certification.trim() : null,
        };
        const { data: createdProvider, error: rpcError } = await supabase.rpc('create_provider', { p_input: input });
        if (rpcError) throw rpcError;
        const created = Array.isArray(createdProvider) ? createdProvider[0] as Record<string, unknown> | undefined : createdProvider as Record<string, unknown> | null;
        const createdProviderId = created?.id ? String(created.id) : '';
        if (!createdProviderId) throw new Error('Supabase did not return the created provider ID.');
        const coveragePayload = deliveryCoverage.map((item) => ({
          governorate_id: item.governorateId,
          city_id: item.cityId ?? null,
          area_id: item.areaId ?? null,
        }));
        const { error: coverageError } = await supabase.rpc('replace_provider_delivery_areas', {
          p_provider_id: createdProviderId,
          p_areas: coveragePayload,
        });
        if (coverageError) throw coverageError;
        onSaved(lt('providerAddedSuccess', language));
      }
    } catch {
      setError(lt('unableSaveProvider', language));
    } finally {
      setSaving(false); setConfirmSave(false);
    }
  };

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={[styles.loading, { textAlign }]}>{t('loadingEllipsis', language)}</Text></View>;

  return (
    <KeyboardAvoidingView style={[styles.container, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}> {providerId ? lt('editProvider', language) : lt('addProvider', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
        <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{lt('providerTypeLabel', language)}</Text>
        <View style={[styles.typeRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['store', 'manufacturer'] as const).map((type) => <TouchableOpacity key={type} disabled={Boolean(providerId)} style={[styles.typeOption, providerType === type && styles.typeOptionActive]} onPress={() => setProviderType(type)}><Ionicons name={type === 'store' ? 'storefront-outline' : 'business-outline'} size={18} color={providerType === type ? '#208AEF' : '#94A3B8'} /><Text style={[styles.typeText, providerType === type && styles.typeTextActive]}>{type === 'store' ? t('store', language) : t('manufacturer', language)}</Text></TouchableOpacity>)}</View>
        <Field isArabic={isArabic} label={lt('providerNameRequired', language)} value={name} onChangeText={setName} />
        <Field isArabic={isArabic} label={t('phoneNumberRequired', language)} value={phone} onChangeText={setPhone} phone />
        <Field isArabic={isArabic} label={t('emailLabel', language)} value={email} onChangeText={setEmail} />
        <Field isArabic={isArabic} label={t('contactPersonRequired', language)} value={contactPerson} onChangeText={setContactPerson} />
        <Field isArabic={isArabic} label={t('descriptionLabel', language)} value={description} onChangeText={setDescription} multiline />
        <LocalImagePicker language={language} label={t('logoImageUrl', language)} value={imageUrl} onChange={setImageUrl} />
        <Field isArabic={isArabic} label={t('minimumOrderValueEGPRequired', language)} value={minimumOrderValue} onChangeText={setMinimumOrderValue} numeric />
        {providerType === 'store' ? <Field isArabic={isArabic} label={t('ratingLabel', language)} value={rating} onChangeText={setRating} numeric /> : <Field isArabic={isArabic} label={t('certification', language)} value={certification} onChangeText={setCertification} />}
        <DeliveryCoverageSection language={language} value={deliveryCoverage} onChange={(coverage) => { setDeliveryCoverage(coverage); setError(''); }} />
        <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={() => { const validation = validate(); if (validation) setError(validation); else setConfirmSave(true); }}><Text style={styles.saveText}>{saving ? t('saving', language) : providerId ? t('saveChanges', language) : lt('addProvider', language)}</Text></TouchableOpacity>
      </ScrollView>
      <Modal visible={confirmSave} transparent animationType="fade" onRequestClose={() => setConfirmSave(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign }]}>{providerId ? lt('saveProviderChangesQuestion', language) : lt('addProviderQuestion', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmSave(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={save} disabled={saving}><Text style={styles.confirmText}>{t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </KeyboardAvoidingView>
  );
}

function Field({ isArabic, label, value, onChangeText, multiline, phone, numeric }: { isArabic: boolean; label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; phone?: boolean; numeric?: boolean }) { const textDirection = isArabic ? 'rtl' : 'ltr'; const textAlign = isArabic ? 'right' : 'left'; return <View style={styles.field}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{label}</Text><TextInput value={value} onChangeText={onChangeText} style={[styles.input, multiline && styles.textArea, { textAlign, writingDirection: textDirection }]} multiline={multiline} keyboardType={phone ? 'phone-pad' : numeric ? 'decimal-pad' : 'default'} /></View>; }
