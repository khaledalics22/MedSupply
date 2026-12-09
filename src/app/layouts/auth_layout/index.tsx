import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, ToastAndroid, TouchableOpacity, View } from 'react-native';

import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { AuthenticationError, ProfileAccountStatusError, ProfileMissingError, ProfileTemporaryError, RegistrationError } from '../../models/auth';
import { t } from '../../i18n';
import styles from './styles';
import { supabase } from '../../../lib/supabase';

type SelectedPharmacyImage = {
  uri: string;
  name: string;
  mimeType: string;
};

type LocationOption = {
  id: string;
  name_ar: string;
  name_en: string;
};

export default function AuthLayout() {
  const { login, register, pendingLoginNotice, rejectedLoginNotice, profileError } = useAuthState();
  const { language, setLanguage } = useAppState();
  const pendingExit = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitInFlight = useRef(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pharmacyName, setPharmacyName] = useState('');
  const [pharmacyAddress, setPharmacyAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [forgotVisible, setForgotVisible] = useState(false);
  const [selectedPharmacyImages, setSelectedPharmacyImages] = useState<SelectedPharmacyImage[]>([]);
  const [governorates, setGovernorates] = useState<LocationOption[]>([]);
  const [cities, setCities] = useState<LocationOption[]>([]);
  const [areas, setAreas] = useState<LocationOption[]>([]);
  const [selectedGovernorateId, setSelectedGovernorateId] = useState('');
  const [selectedCityId, setSelectedCityId] = useState('');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationModal, setLocationModal] = useState<'governorate' | 'city' | 'area' | null>(null);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const resetFeedback = () => { setError(''); setSuccess(''); };

  const validateLogin = () => {
    if (!email.trim() || !password) return t('enterEmailPassword', language);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return t('invalidEmail', language);
    return '';
  };

  const submit = async () => {
    if (submitInFlight.current) return;
    resetFeedback();
    let validation = '';
    if (mode === 'login') {
      validation = validateLogin();
    } else {
      if (!fullName.trim() || !email.trim() || !phone.trim() || !pharmacyName.trim() || !pharmacyAddress.trim() || !password || !confirmPassword) {
        validation = t('completeRequiredFields', language);
      } else if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
        validation = t('invalidEmail', language);
      } else if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)) {
        validation = t('passwordRequirements', language);
      } else if (password !== confirmPassword) {
        validation = t('passwordsDoNotMatch', language);
      } else if (!selectedGovernorateId || !selectedCityId || !selectedAreaId) {
        validation = t('allLocationFieldsRequired', language);
      }
    }

    if (validation) { setError(validation); return; }

    submitInFlight.current = true;
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ fullName, email, phone, password, confirmPassword, pharmacyName, pharmacyAddress, pharmacyImages: selectedPharmacyImages, areaId: selectedAreaId });
        setSuccess(t('registrationSubmitted', language));
      }
    } catch (caught) {
      if (caught instanceof ProfileAccountStatusError && (caught.status === 'pending' || caught.status === 'rejected')) {
        setError('');
      } else if (caught instanceof ProfileAccountStatusError && caught.status === 'inactive') {
        setError(caught.message);
      } else if (caught instanceof ProfileMissingError || caught instanceof ProfileTemporaryError) {
        setError(caught.message);
      } else if (caught instanceof AuthenticationError) {
        setError(t('authenticationFailed', language));
      } else if (caught instanceof RegistrationError) {
        setError(caught.message);
      } else {
        const message = caught instanceof Error ? caught.message : '';
        setError(message.toLowerCase().includes('pharmacy image')
          ? t('imageUploadFailed', language)
          : t('authenticationFailed', language));
      }
    } finally {
      submitInFlight.current = false;
      setLoading(false);
    }
  };

  const switchMode = () => {
    resetFeedback();
    setMode((current) => current === 'login' ? 'register' : 'login');
    setPassword('');
    setConfirmPassword('');
    setSelectedPharmacyImages([]);
    setSelectedGovernorateId('');
    setSelectedCityId('');
    setSelectedAreaId('');
    setLocationModal(null);
  };

  const selectPharmacyImages = async () => {
    resetFeedback();
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('imageUploadFailed', language));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 0,
      quality: 0.85,
      allowsEditing: false,
      exif: false,
    });

    if (result.canceled) return;

    const additions = result.assets
      .filter((asset) => Boolean(asset.uri))
      .map((asset, index) => ({
        uri: asset.uri,
        name: asset.fileName ?? `pharmacy-document-${Date.now()}-${index}.jpg`,
        mimeType: asset.mimeType ?? 'image/jpeg',
      }));

    setSelectedPharmacyImages((current) => {
      const existingUris = new Set(current.map((image) => image.uri));
      return [...current, ...additions.filter((image) => !existingUris.has(image.uri))];
    });
  };

  const removePharmacyImage = (uri: string) => {
    setSelectedPharmacyImages((current) => current.filter((image) => image.uri !== uri));
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode === 'register') {
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        setSelectedPharmacyImages([]);
        setSelectedGovernorateId('');
        setSelectedCityId('');
        setSelectedAreaId('');
        setLocationModal(null);
        return true;
      }
      if (pendingExit.current) {
        BackHandler.exitApp();
        return true;
      }
      pendingExit.current = true;
      ToastAndroid.show(t('pressBackAgain', language), ToastAndroid.SHORT);
      if (exitTimer.current) clearTimeout(exitTimer.current);
      exitTimer.current = setTimeout(() => {
        pendingExit.current = false;
        exitTimer.current = null;
      }, 2000);
      return true;
    });
    return () => {
      subscription.remove();
      if (exitTimer.current) clearTimeout(exitTimer.current);
      pendingExit.current = false;
      exitTimer.current = null;
    };
  }, [mode, language]);

  useEffect(() => {
    if (mode !== 'register' || !supabase) return;

    let active = true;
    setLocationsLoading(true);
    void (async () => {
      const { data, error } = await supabase
        .from('egypt_governorates')
        .select('id,name_ar,name_en')
        .eq('is_active', true)
        .order('name_en', { ascending: true });
      if (!active) return;
      if (error) {
        setError(t('unableLoadLocations', language));
        setGovernorates([]);
      } else {
        setGovernorates((data ?? []) as LocationOption[]);
      }
      setLocationsLoading(false);
    })();

    return () => { active = false; };
  }, [mode, language]);

  useEffect(() => {
    setSelectedCityId('');
    setSelectedAreaId('');
    setCities([]);
    setAreas([]);

    if (!selectedGovernorateId || !supabase) return;

    let active = true;
    setLocationsLoading(true);
    void (async () => {
      const { data, error } = await supabase
        .from('egypt_cities')
        .select('id,name_ar,name_en')
        .eq('is_active', true)
        .eq('governorate_id', selectedGovernorateId)
        .order('name_en', { ascending: true });
      if (!active) return;
      if (error) setError(t('unableLoadLocations', language));
      else setCities((data ?? []) as LocationOption[]);
      setLocationsLoading(false);
    })();

    return () => { active = false; };
  }, [selectedGovernorateId, language]);

  useEffect(() => {
    setSelectedAreaId('');
    setAreas([]);

    if (!selectedCityId || !supabase) return;

    let active = true;
    setLocationsLoading(true);
    void (async () => {
      const { data, error } = await supabase
        .from('egypt_areas')
        .select('id,name_ar,name_en')
        .eq('is_active', true)
        .eq('city_id', selectedCityId)
        .order('name_en', { ascending: true });
      if (!active) return;
      if (error) setError(t('unableLoadLocations', language));
      else setAreas((data ?? []) as LocationOption[]);
      setLocationsLoading(false);
    })();

    return () => { active = false; };
  }, [selectedCityId, language]);

  const locationName = (option: LocationOption) => language === 'ar' ? option.name_ar : option.name_en;

  return (
    <KeyboardAvoidingView style={[styles.root, { direction: textDirection }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={[styles.brandRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            <View style={styles.logo}><Ionicons name="medical" size={30} color="#FFFFFF" /></View>
            <View>
              <Text style={[styles.brandName, { textAlign, writingDirection: textDirection }]}>MedSupply</Text>
              <Text style={[styles.brandTagline, { textAlign, writingDirection: textDirection }]}>{t('trustedMarketplace', language)}</Text>
            </View>
          </View>

          <View style={styles.languageRow}>
            {(['en', 'ar'] as const).map((code) => (
              <TouchableOpacity key={code} style={[styles.languageButton, language === code && styles.languageButtonActive]} onPress={() => setLanguage(code)}>
                <Text style={[styles.languageText, language === code && styles.languageTextActive]}>{code === 'en' ? t('english', language) : t('arabic', language)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{mode === 'login' ? t('welcomeBack', language) : t('createAccount', language)}</Text>
          <Text style={[styles.subtitle, { textAlign, writingDirection: textDirection }]}>{mode === 'login' ? t('loginSubtitle', language) : t('registerSubtitle', language)}</Text>

          {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}
          {success ? <Text style={[styles.success, { textAlign, writingDirection: textDirection }]}>{success}</Text> : null}

          {mode === 'register' ? (
            <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('fullName', language)}</Text><View style={styles.inputRow}><TextInput value={fullName} onChangeText={setFullName} placeholder={t('nameExample', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} autoCapitalize="words" /></View></View>
          ) : null}

          <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('email', language)}</Text><View style={styles.inputRow}><TextInput value={email} onChangeText={setEmail} placeholder="name@example.com" style={[styles.input, { textAlign, writingDirection: textDirection }]} keyboardType="email-address" autoCapitalize="none" /></View></View>

          {mode === 'register' ? (
            <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('phoneNumber', language)}</Text><View style={styles.inputRow}><TextInput value={phone} onChangeText={setPhone} placeholder="+20 100 000 0000" style={[styles.input, { textAlign, writingDirection: textDirection }]} keyboardType="phone-pad" /></View></View>
          ) : null}

          {mode === 'register' ? (
            <View style={styles.fieldWrap}>
              <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('pharmacyName', language)}</Text>
              <View style={styles.inputRow}><TextInput value={pharmacyName} onChangeText={setPharmacyName} placeholder={t('pharmacyExample', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} autoCapitalize="words" /></View>
            </View>
          ) : null}

          {mode === 'register' ? (
            <View style={styles.fieldWrap}>
              <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('pharmacyAddress', language)}</Text>
              <View style={styles.inputRow}><TextInput value={pharmacyAddress} onChangeText={setPharmacyAddress} placeholder={t('addressExample', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} autoCapitalize="words" /></View>
            </View>
          ) : null}

          <View style={styles.fieldWrap}>
            <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('password', language)}</Text>
            <View style={styles.inputRow}>
              <TextInput value={password} onChangeText={setPassword} placeholder={t('password', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} secureTextEntry={!showPassword} autoCapitalize="none" />
              <TouchableOpacity style={styles.iconButton} onPress={() => setShowPassword((current) => !current)} accessibilityLabel={showPassword ? t('hidePassword', language) : t('showPassword', language)}>
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color="#718096" />
              </TouchableOpacity>
            </View>
          </View>

          {mode === 'register' ? (
            <View style={styles.fieldWrap}>
              <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('confirmPassword', language)}</Text>
              <View style={styles.inputRow}><TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder={t('confirmPassword', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} secureTextEntry={!showPassword} autoCapitalize="none" /></View>
            </View>
          ) : (
            <TouchableOpacity style={styles.forgotButton} onPress={() => setForgotVisible(true)}><Text style={styles.forgotText}>{t('forgotPassword', language)}</Text></TouchableOpacity>
          )}

          {mode === 'register' ? (
            <>
              <View style={styles.fieldWrap}>
                <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('governorate', language)}</Text>
                <TouchableOpacity style={styles.locationSelect} onPress={() => setLocationModal('governorate')}>
                  <Text style={[styles.locationSelectText, { textAlign, writingDirection: textDirection }]}> 
                    {selectedGovernorateId ? locationName(governorates.find((item) => item.id === selectedGovernorateId) as LocationOption) : t('selectGovernorate', language)}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color="#718096" />
                </TouchableOpacity>
              </View>

              <View style={[styles.fieldWrap, !selectedGovernorateId && styles.locationDisabled]}>
                <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('cityDistrict', language)}</Text>
                <TouchableOpacity style={styles.locationSelect} onPress={() => selectedGovernorateId && setLocationModal('city')} disabled={!selectedGovernorateId}>
                  <Text style={[styles.locationSelectText, { textAlign, writingDirection: textDirection }]}> 
                    {selectedCityId ? locationName(cities.find((item) => item.id === selectedCityId) as LocationOption) : t('selectCityDistrict', language)}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color="#718096" />
                </TouchableOpacity>
              </View>

              <View style={[styles.fieldWrap, !selectedCityId && styles.locationDisabled]}>
                <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('areaNeighborhood', language)}</Text>
                <TouchableOpacity style={styles.locationSelect} onPress={() => selectedCityId && setLocationModal('area')} disabled={!selectedCityId}>
                  <Text style={[styles.locationSelectText, { textAlign, writingDirection: textDirection }]}> 
                    {selectedAreaId ? locationName(areas.find((item) => item.id === selectedAreaId) as LocationOption) : t('selectAreaNeighborhood', language)}
                  </Text>
                  <Ionicons name="chevron-down" size={18} color="#718096" />
                </TouchableOpacity>
              </View>

              {locationsLoading ? <Text style={[styles.locationLoading, { textAlign, writingDirection: textDirection }]}>{t('loadingLocations', language)}</Text> : null}
            </>
          ) : null}

          {mode === 'register' ? (
            <View style={styles.fieldWrap}>
              <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('pharmacyImagesLabel', language)}</Text>
              <TouchableOpacity
                style={[styles.imagePickerButton, selectedPharmacyImages.length > 0 && styles.imagePickerButtonWithImages]}
                onPress={() => void selectPharmacyImages()}
                activeOpacity={0.8}
              >
                <Ionicons name="images-outline" size={21} color="#208AEF" />
                <Text style={styles.imagePickerText}>{t(selectedPharmacyImages.length > 0 ? 'addMorePharmacyImages' : 'addPharmacyImages', language)}</Text>
              </TouchableOpacity>

              {selectedPharmacyImages.length > 0 ? (
                <View style={[styles.imagePreviewGrid, { direction: textDirection }]}> 
                  {selectedPharmacyImages.map((image) => (
                    <View key={image.uri} style={styles.imagePreviewItem}>
                      <Image source={{ uri: image.uri }} style={styles.imagePreview} resizeMode="cover" />
                      <TouchableOpacity
                        style={styles.imageRemoveButton}
                        onPress={() => removePharmacyImage(image.uri)}
                        activeOpacity={0.8}
                        accessibilityLabel={t('removeImage', language)}
                      >
                        <Ionicons name="close" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {mode === 'login' && pendingLoginNotice ? (
            <Text style={[styles.pendingApprovalText, { textAlign, writingDirection: textDirection }]}>
              {t('pendingAdminApproval', language)}
            </Text>
          ) : null}
          {mode === 'login' && rejectedLoginNotice ? (
            <Text style={[styles.pendingApprovalText, { textAlign, writingDirection: textDirection }]}> 
              {profileError || t('rejectedRegistration', language)}
            </Text>
          ) : null}

          <TouchableOpacity style={[styles.primaryButton, loading && styles.primaryButtonDisabled]} onPress={() => void submit()} disabled={loading}><Text style={loading ? styles.loadingText : styles.primaryText}>{loading ? t('pleaseWait', language) : mode === 'login' ? t('login', language) : t('createAccount', language)}</Text></TouchableOpacity>

          <View style={styles.switchRow}><Text style={[styles.switchText, { writingDirection: textDirection }]}>{mode === 'login' ? t('newPharmacist', language) : t('existingAccount', language)}</Text><TouchableOpacity onPress={switchMode}><Text style={styles.switchLink}>{mode === 'login' ? t('register', language) : t('login', language)}</Text></TouchableOpacity></View>
        </View>
      </ScrollView>

      <Modal visible={locationModal !== null} transparent animationType="fade" onRequestClose={() => setLocationModal(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, styles.locationModalCard]}>
            <Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}> 
              {locationModal === 'governorate'
                ? t('governorate', language)
                : locationModal === 'city'
                  ? t('cityDistrict', language)
                  : t('areaNeighborhood', language)}
            </Text>
            <ScrollView style={styles.locationModalList}>
              {(locationModal === 'governorate' ? governorates : locationModal === 'city' ? cities : areas).map((option) => (
                <TouchableOpacity
                  key={option.id}
                  style={styles.locationOption}
                  onPress={() => {
                    if (locationModal === 'governorate') {
                      setSelectedGovernorateId(option.id);
                      setSelectedCityId('');
                      setSelectedAreaId('');
                      setCities([]);
                      setAreas([]);
                    } else if (locationModal === 'city') {
                      setSelectedCityId(option.id);
                      setSelectedAreaId('');
                      setAreas([]);
                    } else {
                      setSelectedAreaId(option.id);
                    }
                    setLocationModal(null);
                  }}
                >
                  <Text style={[styles.locationOptionText, { textAlign, writingDirection: textDirection }]}>{locationName(option)}</Text>
                  <Ionicons
                    name={(locationModal === 'governorate' && selectedGovernorateId === option.id) || (locationModal === 'city' && selectedCityId === option.id) || (locationModal === 'area' && selectedAreaId === option.id) ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={(locationModal === 'governorate' && selectedGovernorateId === option.id) || (locationModal === 'city' && selectedCityId === option.id) || (locationModal === 'area' && selectedAreaId === option.id) ? '#208AEF' : '#94A3B8'}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={forgotVisible} transparent animationType="fade" onRequestClose={() => setForgotVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('forgotPassword', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('passwordResetUnavailable', language)}</Text><TouchableOpacity style={styles.primaryButton} onPress={() => setForgotVisible(false)}><Text style={styles.primaryText}>{t('yes', language)}</Text></TouchableOpacity></View></View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
