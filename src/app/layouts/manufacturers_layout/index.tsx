import { FlatList, Image, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useState } from 'react';

import AppHeader from '../../components/app_header';
import { iocContainer } from '../../models/ioc_container';
import { t, type LanguageCode } from '../../i18n';
import styles from './styles';

export default function ManufacturersLayout({ language, onBack, onManufacturerSelected }: { language: LanguageCode; onBack: () => void; onManufacturerSelected: (manufacturerId: string) => void }) {
  const database = iocContainer.getDatabase();
  const [manufacturers, setManufacturers] = useState<import('../../models/data_types').Factory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    let active = true;
    database.getActiveFactoriesAsync()
      .then((items) => { if (active) setManufacturers(items); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [database]);

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader language={language} onBack={onBack} title={t('manufacturers', language)} />
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('loadingManufacturers', language)}
        </Text>
      </View>
    );
  }
  if (error) {
    return (
      <View style={styles.container}>
        <AppHeader language={language} onBack={onBack} title={t('manufacturers', language)} />
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('unableLoadFactories', language)}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t('manufacturers', language)} />
      {manufacturers.length === 0 ? (
        <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>
          {t('noManufacturersAvailable', language)}
        </Text>
      ) : null}
      <FlatList data={manufacturers} numColumns={2} keyExtractor={(item) => item.id} contentContainerStyle={styles.gridContent} columnWrapperStyle={styles.gridRow} renderItem={({ item }) => (
        <TouchableOpacity activeOpacity={0.8} onPress={() => onManufacturerSelected(item.id)} style={styles.cardWrapper}>
          <View style={styles.card}>
            <Image source={{ uri: item.image }} style={styles.image} />
            <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.name}</Text>
            <Text style={[styles.description, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.description}</Text>
          </View>
        </TouchableOpacity>
      )} />
    </View>
  );
}
