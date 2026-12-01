import { FlatList, Image, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useState } from 'react';

import AppHeader from '../../components/app_header';
import { iocContainer } from '../../models/ioc_container';
import { t, type LanguageCode } from '../../i18n';
import styles from './styles';

export default function SpecialtyLayout({ language, onBack, onSpecialtySelected }: { language: LanguageCode; onBack: () => void; onSpecialtySelected: (specialtyId: string) => void }) {
  const database = iocContainer.getDatabase();
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    let active = true;
    database.getSpecialtiesAsync()
      .then((items) => { if (active) setSpecialties(items); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [database]);

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t('specialties', language)} />
      {loading ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('loadingSpecialties', language)}
        </Text>
      ) : error ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('unableLoadSpecialties', language)}
        </Text>
      ) : specialties.length === 0 ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('noSpecialtiesAvailable', language)}
        </Text>
      ) : null}
      <FlatList
        data={specialties}
        numColumns={2}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        renderItem={({ item }) => (
          <TouchableOpacity activeOpacity={0.8} onPress={() => onSpecialtySelected(item.id)} style={styles.cardWrapper}>
            <View style={styles.card}>
              <Image source={{ uri: item.image }} style={styles.image} />
              <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.name}</Text>
              <Text style={[styles.description, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.description}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
