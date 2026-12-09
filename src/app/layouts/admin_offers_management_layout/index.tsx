import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

type OfferRow = {
  providerId: string;
  productId: string;
  providerName: string;
  providerType: string;
  productName: string;
  consumerPrice: number;
  pharmacistPrice: number;
  discountPercentage: number;
  stockQuantity: number;
  isAvailable: boolean;
};

function relationRow(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) return value[0] as Record<string, unknown> | undefined;
  return value as Record<string, unknown> | undefined;
}

export default function AdminOffersManagementLayout({ onBack }: { onBack: () => void }) {
  const { language } = useAppState();
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    const loadOffers = async () => {
      setLoading(true);
      setError(false);
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error: queryError } = await supabase
          .from('product_offers')
          .select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available,providers(id,name,provider_type),products(id,name,arabic_name,dosage)')
          .order('updated_at', { ascending: false })
          .limit(500);
        if (queryError) throw queryError;
        if (!active) return;

        setOffers((data ?? []).map((row) => {
          const provider = relationRow(row.providers);
          const product = relationRow(row.products);
          return {
            providerId: String(row.provider_id),
            productId: String(row.product_id),
            providerName: provider?.name ? String(provider.name) : String(row.provider_id),
            providerType: provider?.provider_type ? String(provider.provider_type) : '',
            productName: product?.name
              ? (isArabic && product.arabic_name ? String(product.arabic_name) : String(product.name))
              : String(row.product_id),
            consumerPrice: Number(row.consumer_price ?? 0),
            pharmacistPrice: Number(row.pharmacist_price ?? 0),
            discountPercentage: Number(row.discount_percentage ?? 0),
            stockQuantity: Number(row.stock_quantity ?? 0),
            isAvailable: Boolean(row.is_available),
          };
        }));
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadOffers();
    return () => { active = false; };
  }, [refreshVersion, isArabic]);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'إدارة العروض' : 'Offers Management'}</Text>
        <View style={styles.headerSpace} />
      </View>

      {loading ? (
        <Text style={[styles.message, { textAlign, writingDirection: textDirection }]}>{t('loadingEllipsis', language)}</Text>
      ) : error ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={38} color="#BE123C" />
          <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'تعذر تحميل العروض.' : 'Unable to load offers.'}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setRefreshVersion((value) => value + 1)}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={offers}
          keyExtractor={(item) => `${item.providerId}:${item.productId}`}
          contentContainerStyle={styles.list}
          refreshing={loading}
          onRefresh={() => setRefreshVersion((value) => value + 1)}
          ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="pricetag-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'لا توجد عروض.' : 'No offers found.'}</Text></View>}
          renderItem={({ item }) => (
            <View style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              <View style={styles.icon}><Ionicons name="pricetag-outline" size={22} color="#208AEF" /></View>
              <View style={styles.info}>
                <Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{item.productName}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('providerLabel', language)}: {item.providerName}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.providerType === 'store' ? t('store', language) : item.providerType === 'manufacturer' ? t('manufacturer', language) : item.providerType}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('stockLabel', language)}: {item.stockQuantity} • {t(item.isAvailable ? 'active' : 'inactive', language)}</Text>
                <View style={[styles.prices, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                  <Text style={styles.consumer}>{item.consumerPrice.toFixed(2)} {t('currencyEGP', language)}</Text>
                  <Text style={styles.pharmacist}>{item.pharmacistPrice.toFixed(2)} {t('currencyEGP', language)}</Text>
                  <Text style={styles.discount}>-{item.discountPercentage}%</Text>
                </View>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}
