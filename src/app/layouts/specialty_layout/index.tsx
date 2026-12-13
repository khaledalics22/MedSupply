import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AppHeader from '../../components/app_header';
import { iocContainer } from '../../models/ioc_container';
import { t, type LanguageCode } from '../../i18n';
import styles from './styles';
import { getLocalizedCategoryDescription, getLocalizedCategoryName } from '../../utils/category_localization';

export default function SpecialtyLayout({ language, onBack, onSpecialtySelected }: { language: LanguageCode; onBack: () => void; onSpecialtySelected: (specialtyId: string) => void }) {
  const database = iocContainer.getDatabase();
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';
  const insets = useSafeAreaInsets();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    database.getProductCategoriesAsync()
      .then((items) => { if (active) setSpecialties(items); })
      .catch((caught) => {
        if (__DEV__) console.error('[DIAG][specialties] category load failed', { reason: caught instanceof Error ? caught.message : String(caught) });
        if (active) setError(true);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [database, refreshVersion]);

  const refresh = () => {
    setRefreshVersion((value) => value + 1);
  };

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t('specialties', language)} />
      {loading ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('loadingSpecialties', language)}
        </Text>
      ) : error ? (
        <View>
          <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
            {t('unableLoadSpecialties', language)}
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setRefreshVersion((value) => value + 1)}>
            <Text style={styles.retryText}>{t('retry', language)}</Text>
          </TouchableOpacity>
        </View>
      ) : specialties.length === 0 ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('noSpecialtiesAvailable', language)}
        </Text>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        data={specialties}
        numColumns={2}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.gridContent, { paddingBottom: 16 + insets.bottom + 62 }]}
        columnWrapperStyle={styles.gridRow}
        refreshing={loading && specialties.length > 0}
        onRefresh={refresh}
        renderItem={({ item }) => (
          <TouchableOpacity activeOpacity={0.8} onPress={() => onSpecialtySelected(item.id)} style={styles.cardWrapper}>
            <View style={styles.card}>
              <View style={styles.imagePlaceholder}>
                <Ionicons name="medkit-outline" size={38} color="#208AEF" />
              </View>
              <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{getLocalizedCategoryName(item.legacyId ?? item.id, language, item.name)}</Text>
              <Text style={[styles.description, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{getLocalizedCategoryDescription(item.legacyId ?? item.id, language, item.description)}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
