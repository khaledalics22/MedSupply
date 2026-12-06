import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, ToastAndroid, TouchableOpacity, View } from 'react-native';

import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { ProfileAccountStatusError } from '../../models/auth';
import { t } from '../../i18n';
import styles from './styles';

type SelectedPharmacyImage = {
  uri: string;
  name: string;
  mimeType: string;
};

export default function AuthLayout() {
  const { login, register, pendingLoginNotice, rejectedLoginNotice } = useAuthState();
  const { language, setLanguage } = useAppState();
  const pendingExit = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    resetFeedback();
    const validation = mode === 'login'
      ? validateLogin()
      : (!fullName.trim() || !email.trim() || !phone.trim() || !pharmacyName.trim() || !pharmacyAddress.trim() || !password || !confirmPassword
        ? t('completeRequiredFields', language)
        : !/^\S+@\S+\.\S+$/.test(email.trim())
          ? t('invalidEmail', language)
          : !/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)
            ? t('passwordRequirements', language)
            : password !== confirmPassword ? t('passwordsDoNotMatch', language) : '');

    if (validation) { setError(validation); return; }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ fullName, email, phone, password, confirmPassword, pharmacyName, pharmacyAddress, pharmacyImages: selectedPharmacyImages });
        setSuccess(t('registrationSubmitted', language));
      }
    } catch (caught) {
      if (caught instanceof ProfileAccountStatusError && (caught.status === 'pending' || caught.status === 'rejected')) {
        setError('');
      } else {
        const message = caught instanceof Error ? caught.message : '';
        setError(message.toLowerCase().includes('pharmacy image')
          ? t('imageUploadFailed', language)
          : t('authenticationFailed', language));
      }
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    resetFeedback();
    setMode((current) => current === 'login' ? 'register' : 'login');
    setPassword('');
    setConfirmPassword('');
    setSelectedPharmacyImages([]);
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
            <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('pharmacyName', language)}</Text><View style={styles.inputRow}><TextInput value={pharmacyName} onChangeText={setPharmacyName} placeholder={t('pharmacyExample', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} autoCapitalize="words" /></View></View>
          ) : null}

          {mode === 'register' ? (
            <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('pharmacyAddress', language)}</Text><View style={styles.inputRow}><TextInput value={pharmacyAddress} onChangeText={setPharmacyAddress} placeholder={t('addressExample', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} autoCapitalize="words" /></View></View>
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
            <View style={styles.fieldWrap}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('confirmPassword', language)}</Text><View style={styles.inputRow}><TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder={t('confirmPassword', language)} style={[styles.input, { textAlign, writingDirection: textDirection }]} secureTextEntry={!showPassword} autoCapitalize="none" /></View></View>
          ) : (
            <TouchableOpacity style={styles.forgotButton} onPress={() => setForgotVisible(true)}><Text style={styles.forgotText}>{t('forgotPassword', language)}</Text></TouchableOpacity>
          )}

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
              {t('rejectedRegistration', language)}
            </Text>
          ) : null}

          <TouchableOpacity style={[styles.primaryButton, loading && styles.primaryButtonDisabled]} onPress={() => void submit()} disabled={loading}><Text style={loading ? styles.loadingText : styles.primaryText}>{loading ? t('pleaseWait', language) : mode === 'login' ? t('login', language) : t('createAccount', language)}</Text></TouchableOpacity>

          <View style={styles.switchRow}><Text style={[styles.switchText, { writingDirection: textDirection }]}>{mode === 'login' ? t('newPharmacist', language) : t('existingAccount', language)}</Text><TouchableOpacity onPress={switchMode}><Text style={styles.switchLink}>{mode === 'login' ? t('register', language) : t('login', language)}</Text></TouchableOpacity></View>
        </View>
      </ScrollView>

      <Modal visible={forgotVisible} transparent animationType="fade" onRequestClose={() => setForgotVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('forgotPassword', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('passwordResetUnavailable', language)}</Text><TouchableOpacity style={styles.primaryButton} onPress={() => setForgotVisible(false)}><Text style={styles.primaryText}>{t('yes', language)}</Text></TouchableOpacity></View></View>
      </Modal>
    </KeyboardAvoidingView>
  );
}
