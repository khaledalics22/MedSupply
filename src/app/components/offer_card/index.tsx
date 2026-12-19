import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';

import type { LanguageCode } from '../../i18n';
import type { SearchOffer } from '../../models/data_types';
import ProductImage from '../product_image';
import { OfferNames, OfferPricing, OfferProductFields, OfferProvider, OfferStock } from '../offer_presentation';
import styles from './styles';

export type OfferCardProps = {
  offer: SearchOffer;
  language: LanguageCode;
  onPress: () => void;
  onProviderPress?: () => void;
};

export default function OfferCard({ offer, language, onPress, onProviderPress }: OfferCardProps) {
  const isArabic = language === 'ar';
  const cardDirection = isArabic ? 'row-reverse' : 'row';

  return (
    <TouchableOpacity style={[styles.card, { flexDirection: cardDirection }]} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.icon}><Ionicons name="pricetag-outline" size={22} color="#208AEF" /></View>
      <View style={styles.info}>
        <OfferNames offer={offer} language={language} />
        {onProviderPress ? (
          <TouchableOpacity onPress={onProviderPress} activeOpacity={0.7}>
            <OfferProvider offer={offer} language={language} />
          </TouchableOpacity>
        ) : (
          <OfferProvider offer={offer} language={language} />
        )}
        <OfferProductFields offer={offer} language={language} />
        <OfferStock offer={offer} language={language} />
        <OfferPricing offer={offer} language={language} />
      </View>
      <ProductImage uri={offer.imageUrl} style={styles.offerImage} />
    </TouchableOpacity>
  );
}
