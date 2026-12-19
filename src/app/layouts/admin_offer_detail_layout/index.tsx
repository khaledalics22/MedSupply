import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { iocContainer } from '../../models/ioc_container';
import type { SearchOffer } from '../../models/data_types';
import { formatOfferStock, OfferDetailField, OfferPricing } from '../../components/offer_presentation';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';
import ProductImage from '../../components/product_image';

type OfferDetails = SearchOffer;

export default function AdminOfferDetailLayout({ providerId, productId, onBack, onProviderDetails }: { providerId: string; productId: string; onBack: () => void; onProviderDetails: (providerId: string) => void }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const [offer, setOffer] = useState<OfferDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        const row = await iocContainer.getDatabase().getAdminOfferByProviderProductAsync(providerId, productId);
        if (!active) return;
        setOffer(row ?? null);
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : (isArabic ? 'تعذر تحميل تفاصيل العرض.' : 'Unable to load offer details.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [providerId, productId, isArabic]);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'تفاصيل العرض' : 'Offer Details'}</Text>
        <View style={styles.headerSpace} />
      </View>
      {loading ? <View style={styles.contentLoading}><ActivityIndicator size="small" color="#208AEF" /></View> : error ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{error}</Text></View>
      ) : !offer ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{isArabic ? 'العرض غير موجود.' : 'Offer not found.'}</Text></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <ProductImage 
            uri={offer.imageUrl}
            style={styles.image}
          />
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'معلومات المنتج' : 'Product information'}</Text>
            <OfferDetailField language={language} label={isArabic ? 'الاسم بالإنجليزية' : 'English name'} value={offer.productName} />
            <OfferDetailField language={language} label={isArabic ? 'الاسم بالعربية' : 'Arabic name'} value={offer.arabicName || '—'} />
            <OfferDetailField language={language} label={t('strength', language)} value={offer.strength || '—'} />
            <OfferDetailField language={language} label={t('usesLabel', language)} value={offer.uses || '—'} />
            <OfferDetailField language={language} label={t('categoryLabel', language)} value={offer.category || '—'} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'معلومات العرض' : 'Offer information'}</Text>
            <OfferPricing offer={offer} language={language} />
            <OfferDetailField language={language} label={t('stockQuantity', language)} value={formatOfferStock(offer, language)} />
            <OfferDetailField language={language} label={t('availability', language)} value={t(offer.isAvailable ? 'active' : 'inactive', language)} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'المورّد المرتبط' : 'Associated provider'}</Text>
            <OfferDetailField language={language} label={isArabic ? 'المورّد' : 'Provider'} value={offer.providerName} />
            <OfferDetailField language={language} label={isArabic ? 'النوع' : 'Type'} value={offer.providerType === 'store' ? t('store', language) : t('manufacturer', language)} />
            <TouchableOpacity style={styles.providerButton} onPress={() => onProviderDetails(offer.providerId)}>
              <Ionicons name="business-outline" size={18} color="#208AEF" />
              <Text style={styles.providerButtonText}>{isArabic ? 'فتح تفاصيل المورّد' : 'Open provider details'}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
