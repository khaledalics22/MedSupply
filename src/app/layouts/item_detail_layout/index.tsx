import { Ionicons } from '@expo/vector-icons';
import { Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { getLocalizedItem, t, type LanguageCode } from '../../i18n';
import { Item, ItemType } from '../../utils/types';
import styles from './styles';

type ItemDetailLayoutProps = {
  item: Item;
  language: LanguageCode;
  onBack: () => void;
};

export default function ItemDetailLayout({ item, language, onBack }: ItemDetailLayoutProps) {
  const localizedItem = getLocalizedItem(item, language);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const itemTypeLabels: Record<string, string> = {
    medicine: t('itemTypeMedicine', language),
    product: t('itemTypeProduct', language),
    store: t('itemTypeStore', language),
    factory: t('itemTypeFactory', language),
    pharmacy: t('itemTypePharmacy', language),
  };

  const renderDetails = () => {
    switch (localizedItem.type) {
      case ItemType.Medicine:
        return (
          <View style={styles.detailsCard}>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('price', language)}</Text>
              <Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.price} {t('currencyEGP', language)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('discount', language)}</Text>
              <Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.discount}%</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('dosage', language)}</Text>
              <Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.dosage}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('stock', language)}</Text>
              <Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.stock} {t('unitsLabel', language)}</Text>
            </View>
          </View>
        );
      case ItemType.Store:
        return (
          <View style={styles.detailsCard}>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('address', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.address}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('phone', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.phone}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('openHours', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.openHours}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('rating', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.rating}/5</Text></View>
          </View>
        );
      case ItemType.Factory:
        return (
          <View style={styles.detailsCard}>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('detailLocationLabel', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.location}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('detailCertificationLabel', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.certification}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('detailCapacityLabel', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.productionCapacity}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('phone', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.phone}</Text></View>
          </View>
        );
      case ItemType.Pharmacy:
        return (
          <View style={styles.detailsCard}>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('address', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.address}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('phone', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.phone}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('delivery', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.deliveryHours}</Text></View>
            <View style={styles.detailRow}><Text style={[styles.detailLabel, { textAlign, writingDirection: textDirection }]}>{t('availableNow', language)}</Text><Text style={[styles.detailValue, { textAlign, writingDirection: textDirection }]}>{localizedItem.availableNow ? t('yes', language) : t('no', language)}</Text></View>
          </View>
        );
      default:
        return null;
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{localizedItem.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Image source={{ uri: localizedItem.image }} style={styles.image} />
        <Text style={[styles.typeBadge, { writingDirection: textDirection }]}>{itemTypeLabels[localizedItem.type] ?? localizedItem.type}</Text>
        <Text style={[styles.description, { textAlign, writingDirection: textDirection }]}>{localizedItem.description}</Text>
        {renderDetails()}
      </ScrollView>
    </View>
  );
}
