import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import ProductImage from '../../components/product_image';
import { calculatePharmacistPrice } from '../../models/database';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

type OfferDetails = {
  providerId: string;
  providerName: string;
  providerType: string;
  productId: string;
  productName: string;
  arabicName: string;
  strength: string;
  uses: string;
  category: string;
  description: string;
  imageUrl: string;
  consumerPrice: number;
  discountPercentage: number;
  pharmacistPrice: number;
  stockQuantity: number | null;
  isAvailable: boolean;
};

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
        if (!supabase) throw new Error('Supabase is not configured.');
        let result = await supabase
          .from('product_offers')
          .select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available,providers(id,name,provider_type),products(id,name,arabic_name,strength,uses,category,description,image_url)')
          .eq('provider_id', providerId)
          .eq('product_id', productId)
          .maybeSingle();
        if (result.error) {
          result = await supabase
            .from('product_offers')
            .select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available,providers(id,name,provider_type),products(id,name,arabic_name,strength,uses,category,description)')
            .eq('provider_id', providerId)
            .eq('product_id', productId)
            .maybeSingle();
        }
        if (result.error) throw result.error;
        if (!active) return;
        const row = result.data as Record<string, unknown> | null;
        if (!row) { setOffer(null); return; }
        const provider = Array.isArray(row.providers) ? row.providers[0] as Record<string, unknown> : row.providers as Record<string, unknown>;
        const product = Array.isArray(row.products) ? row.products[0] as Record<string, unknown> : row.products as Record<string, unknown>;
        const consumerPrice = Number(row.consumer_price ?? 0);
        const discountPercentage = Number(row.discount_percentage ?? 0);
        setOffer({
          providerId,
          providerName: String(provider?.name ?? providerId),
          providerType: String(provider?.provider_type ?? ''),
          productId,
          productName: String(product?.name ?? productId),
          arabicName: String(product?.arabic_name ?? ''),
          strength: String(product?.strength ?? ''),
          uses: String(product?.uses ?? ''),
          category: String(product?.category ?? ''),
          description: String(product?.description ?? ''),
          imageUrl: String(product?.image_url ?? ''),
          consumerPrice,
          discountPercentage,
          pharmacistPrice: row.pharmacist_price == null ? calculatePharmacistPrice(consumerPrice, discountPercentage) : Number(row.pharmacist_price),
          stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
          isAvailable: Boolean(row.is_available),
        });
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
          <ProductImage uri={offer.imageUrl} style={styles.image} />
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'معلومات المنتج' : 'Product information'}</Text>
            <DetailField isArabic={isArabic} label={isArabic ? 'الاسم بالإنجليزية' : 'English name'} value={offer.productName} />
            <DetailField isArabic={isArabic} label={isArabic ? 'الاسم بالعربية' : 'Arabic name'} value={offer.arabicName || '—'} />
            <DetailField isArabic={isArabic} label={t('strength', language)} value={offer.strength || '—'} />
            <DetailField isArabic={isArabic} label={isArabic ? 'الاستخدامات' : 'Uses'} value={offer.uses || '—'} />
            <DetailField isArabic={isArabic} label={t('categoryLabel', language)} value={offer.category || '—'} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'معلومات العرض' : 'Offer information'}</Text>
            <DetailField isArabic={isArabic} label={t('consumerPrice', language)} value={`${offer.consumerPrice.toFixed(2)} ${t('currencyEGP', language)}`} />
            <DetailField isArabic={isArabic} label={t('discount', language)} value={`${offer.discountPercentage}%`} />
            <DetailField isArabic={isArabic} label={t('pharmacistPrice', language)} value={`${offer.pharmacistPrice.toFixed(2)} ${t('currencyEGP', language)}`} />
            <DetailField isArabic={isArabic} label={t('stockQuantity', language)} value={offer.stockQuantity == null ? (isArabic ? 'غير محدود' : 'Unlimited') : String(offer.stockQuantity)} />
            <DetailField isArabic={isArabic} label={t('availability', language)} value={t(offer.isAvailable ? 'active' : 'inactive', language)} />
          </View>
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'المورّد المرتبط' : 'Associated provider'}</Text>
            <DetailField isArabic={isArabic} label={isArabic ? 'المورّد' : 'Provider'} value={offer.providerName} />
            <DetailField isArabic={isArabic} label={isArabic ? 'النوع' : 'Type'} value={offer.providerType === 'store' ? t('store', language) : t('manufacturer', language)} />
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

function DetailField({ isArabic, label, value }: { isArabic: boolean; label: string; value: string }) {
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  return <View style={styles.field}><Text style={[styles.fieldLabel, { textAlign, writingDirection: textDirection }]}>{label}</Text><Text style={[styles.fieldValue, { textAlign, writingDirection: textDirection }]}>{value}</Text></View>;
}
