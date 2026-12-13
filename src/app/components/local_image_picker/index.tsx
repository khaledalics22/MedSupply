import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';

import { t, type LanguageCode } from '../../i18n';
import styles from './styles';

export default function LocalImagePicker({
  language,
  label,
  value,
  onChange,
  editable = true,
}: {
  language: LanguageCode;
  label: string;
  value: string;
  onChange: (uri: string) => void;
  editable?: boolean;
}) {
  const [error, setError] = useState('');
  const isArabic = language === 'ar';

  const selectImage = async () => {
    if (!editable) return;
    setError('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(t('imageUploadFailed', language));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      allowsEditing: true,
      quality: 0.75,
      base64: true,
      exif: false,
    });

    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    const uri = asset.base64
      ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`
      : asset.uri;
    if (uri) onChange(uri);
  };

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{label}</Text>
      {value ? (
        <Image
          source={{ uri: value }}
          style={styles.preview}
          resizeMode="cover"
        />
      ) : null}
      {editable ? (
        <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={styles.pickButton} onPress={() => void selectImage()}>
            <Ionicons name="image-outline" size={18} color="#208AEF" />
            <Text style={styles.pickText}>{t(value ? 'addMorePharmacyImages' : 'addPharmacyImages', language)}</Text>
          </TouchableOpacity>
          {value ? (
            <TouchableOpacity style={styles.removeButton} onPress={() => onChange('')}>
              <Text style={styles.removeText}>{t('removeImage', language)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}
