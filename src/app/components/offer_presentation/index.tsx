import { Text, View } from 'react-native';

import type { LanguageCode } from '../../i18n';
import { t } from '../../i18n';
import type { SearchOffer } from '../../models/data_types';
import styles from './styles';

export function formatOfferStock(offer: Pick<SearchOffer, 'stockQuantity' | 'isAvailable'>, language: LanguageCode): string {
  const isArabic = language === 'ar';
  if (offer.stockQuantity == null) return t('unlimitedStock', language);
  if (offer.stockQuantity === 0) return t('outOfStock', language);
  return `${t('stockLabel', language)}: ${offer.stockQuantity}`;
}

export function OfferNames({ offer, language }: { offer: Pick<SearchOffer, 'productName' | 'arabicName'>; language: LanguageCode }) {
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  return (
    <View style={styles.names}>
      <Text numberOfLines={2} style={[styles.englishName, { textAlign: align, writingDirection: direction }]}>{offer.productName || '—'}</Text>
      {offer.arabicName ? <Text numberOfLines={2} style={[styles.arabicName, { textAlign: 'right', writingDirection: 'rtl' }]}>{offer.arabicName}</Text> : null}
    </View>
  );
}

export function OfferProvider({ offer, language }: { offer: Pick<SearchOffer, 'providerName' | 'providerType'>; language: LanguageCode }) {
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  const providerType = offer.providerType === 'manufacturer' ? t('manufacturer', language) : t('store', language);
  return (
    <View style={styles.provider}>
      <Text style={[styles.providerName, { textAlign: align, writingDirection: direction }]}>{t('providerLabel', language)}: {offer.providerName || '—'}</Text>
      <Text style={[styles.providerType, { textAlign: align, writingDirection: direction }]}>{providerType}</Text>
    </View>
  );
}

export function OfferProductFields({ offer, language }: { offer: Pick<SearchOffer, 'strength' | 'category' | 'uses'>; language: LanguageCode }) {
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  const fields = [
    offer.strength ? `${t('strength', language)}: ${offer.strength}` : null,
    offer.category ? `${t('categoryLabel', language)}: ${offer.category}` : null,
    offer.uses ? `${t('usesLabel', language)}: ${offer.uses}` : null,
  ].filter((value): value is string => Boolean(value));
  return fields.length ? (
    <Text style={[styles.productMeta, { textAlign: align, writingDirection: direction }]}>{fields.join(' • ')}</Text>
  ) : null;
}

export function OfferPricing({ offer, language, showConsumer = true }: { offer: Pick<SearchOffer, 'consumerPrice' | 'discountPercentage' | 'pharmacistPrice'>; language: LanguageCode; showConsumer?: boolean }) {
  const isArabic = language === 'ar';
  const currency = t('currencyEGP', language);
  return (
    <View style={[styles.pricing, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
      {showConsumer ? <Text style={styles.consumerPrice}>{offer.consumerPrice.toFixed(2)} {currency}</Text> : null}
      <Text style={styles.pharmacistPrice}>{offer.pharmacistPrice.toFixed(2)} {currency}</Text>
      {offer.discountPercentage > 0 ? <Text style={styles.discount}>-{offer.discountPercentage}%</Text> : null}
    </View>
  );
}

export function OfferStock({ offer, language }: { offer: Pick<SearchOffer, 'stockQuantity' | 'isAvailable'>; language: LanguageCode }) {
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  return (
    <Text style={[styles.stock, { textAlign: align, writingDirection: direction }]}>
      {formatOfferStock(offer, language)} • {t(offer.isAvailable ? 'active' : 'inactive', language)}
    </Text>
  );
}

export function OfferDetailField({ language, label, value }: { language: LanguageCode; label: string; value: string }) {
  const isArabic = language === 'ar';
  const direction = isArabic ? 'rtl' : 'ltr';
  const align = isArabic ? 'right' : 'left';
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { textAlign: align, writingDirection: direction }]}>{label}</Text>
      <Text style={[styles.fieldValue, { textAlign: align, writingDirection: direction }]}>{value}</Text>
    </View>
  );
}
