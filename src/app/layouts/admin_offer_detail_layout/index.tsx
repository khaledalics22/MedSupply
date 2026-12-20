import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { iocContainer } from '../../models/ioc_container';
import type { SearchOffer } from '../../models/data_types';
import { formatOfferStock, OfferDetailField, OfferPricing } from '../../components/offer_presentation';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache } from '../../state/layout_cache';
import styles from './styles';
import ProductImage from '../../components/product_image';
import { lt } from '../../utils/localization';

type OfferDetails = SearchOffer;

export default function AdminOfferDetailLayout({ providerId, productId, onBack, onProviderDetails }: { providerId: string; productId: string; onBack: () => void; onProviderDetails: (providerId: string) => void }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const [offer, setOffer] = useState<OfferDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const offerCache = useLazyLayoutCache<OfferDetails | null | undefined>(
    `admin:offer-detail:${providerId}:${productId}:language=${isArabic ? 'ar' : 'en'}`,
    () => iocContainer.getDatabase().getAdminOfferByProviderProductAsync(providerId, productId),
    { scope: accountScope, layoutId: 'admin:offer-detail' },
  );

  useEffect(() => {
    setLoading(offerCache.loading);
    setError(offerCache.error ? lt('unableLoadOfferDetails', language) : '');
    if (offerCache.data != null) setOffer(offerCache.data);
  }, [offerCache.loading, offerCache.error, offerCache.data, language]);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{t('offerDetailsTitle', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      {loading ? <View style={styles.contentLoading}><ActivityIndicator size="small" color="#208AEF" /></View> : error ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{error}</Text></View>
      ) : !offer ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{lt('offerNotFound', language)}</Text></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <ProductImage 
            uri={offer.imageUrl}
            style={styles.image}
          />
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{t('productInformation', language)}</Text>
            <OfferDetailField language={language} label={t('englishProductName', language)} value={offer.productName} />
            <OfferDetailField language={language} label={t('arabicProductName', language)} value={offer.arabicName || '—'} />
            <OfferDetailField language={language} label={t('strength', language)} value={offer.strength || '—'} />
            <OfferDetailField language={language} label={t('usesLabel', language)} value={offer.uses || '—'} />
            <OfferDetailField language={language} label={t('categoryLabel', language)} value={offer.category || '—'} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{t('offerInformation', language)}</Text>
            <OfferPricing offer={offer} language={language} />
            <OfferDetailField language={language} label={t('stockQuantity', language)} value={formatOfferStock(offer, language)} />
            <OfferDetailField language={language} label={t('availability', language)} value={t(offer.isAvailable ? 'active' : 'inactive', language)} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{t('associatedProvider', language)}</Text>
            <OfferDetailField language={language} label={t('providerLabel', language)} value={offer.providerName} />
            <OfferDetailField language={language} label={lt('providerTypeLabel', language)} value={offer.providerType === 'store' ? t('store', language) : t('manufacturer', language)} />
            <TouchableOpacity style={styles.providerButton} onPress={() => onProviderDetails(offer.providerId)}>
              <Ionicons name="business-outline" size={18} color="#208AEF" />
              <Text style={styles.providerButtonText}>{t('openProviderDetails', language)}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
