import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import ProductImage from '../../components/product_image';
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
  stockQuantity: number | null;
  isAvailable: boolean;
  imageUrl?: string;
};

function relationRow(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) return value[0] as Record<string, unknown> | undefined;
  return value as Record<string, unknown> | undefined;
}

export default function AdminOffersManagementLayout({ onBack, onProviderSelected, onAddOffer, onImportOffers, onOfferSelected, refreshVersion: externalRefreshVersion = 0 }: { onBack: () => void; onProviderSelected: (providerId: string) => void; onAddOffer: () => void; onImportOffers: () => void; onOfferSelected: (providerId: string, productId: string) => void; refreshVersion?: number }) {
  const { language } = useAppState();
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [requestInFlight, setRequestInFlight] = useState(false);
  const PAGE_SIZE = 25;
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    setOffset(0);
    setHasMore(true);
  }, [externalRefreshVersion]);

  useEffect(() => {
    let active = true;
    const loadOffers = async () => {
      if (requestInFlight) return;
      setRequestInFlight(true);
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error: queryError } = await supabase
          .from('product_offers')
          .select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available,updated_at,providers(id,name,provider_type),products(id,name,arabic_name,dosage,image_url)')
          .order('updated_at', { ascending: false })
          .order('provider_id', { ascending: true })
          .order('product_id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        if (queryError) throw queryError;
        if (!active) return;

        const mapped = (data ?? []).map((row) => {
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
            stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
            isAvailable: Boolean(row.is_available),
            imageUrl: product?.image_url == null ? undefined : String(product.image_url),
          };
        });

        setOffers((current) => offset === 0 ? mapped : [...current, ...mapped]);
        setHasMore(mapped.length === PAGE_SIZE);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) {
          setLoading(false);
          setLoadingMore(false);
          setRequestInFlight(false);
        }
      }
    };
    void loadOffers();
    return () => { active = false; };
  }, [refreshVersion, externalRefreshVersion, isArabic, offset]);

  const loadMore = () => {
    if (loading || loadingMore || requestInFlight || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(true);
    setRefreshVersion((value) => value + 1);
  };

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'إدارة العروض' : 'Offers Management'}</Text>
        <View style={{ flexDirection: isArabic ? 'row-reverse' : 'row', gap: 8 }}>
          <TouchableOpacity style={styles.importButton} onPress={onImportOffers} accessibilityLabel={isArabic ? 'استيراد عروض Excel' : 'Import offers from Excel'}>
            <Ionicons name="document-text-outline" size={20} color="#208AEF" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.addButton} onPress={onAddOffer} accessibilityLabel={isArabic ? 'إضافة عرض' : 'Add Offer'}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <Text style={[styles.message, { textAlign, writingDirection: textDirection }]}>{t('loadingEllipsis', language)}</Text>
      ) : error ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={38} color="#BE123C" />
          <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'تعذر تحميل العروض.' : 'Unable to load offers.'}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={refresh}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={offers}
          keyExtractor={(item) => `${item.providerId}:${item.productId}`}
          contentContainerStyle={styles.list}
          refreshing={loading}
          onRefresh={refresh}
          ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="pricetag-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{isArabic ? 'لا توجد عروض.' : 'No offers found.'}</Text></View>}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onOfferSelected(item.providerId, item.productId)} activeOpacity={0.8}>
              <View style={styles.icon}><Ionicons name="pricetag-outline" size={22} color="#208AEF" /></View>
              <View style={styles.info}>
                <Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{item.productName}</Text>
                <TouchableOpacity onPress={() => onProviderSelected(item.providerId)} activeOpacity={0.7}>
                  <Text style={[styles.providerName, { textAlign, writingDirection: textDirection }]}>{t('providerLabel', language)}: {item.providerName}</Text>
                  <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.providerType === 'store' ? t('store', language) : item.providerType === 'manufacturer' ? t('manufacturer', language) : item.providerType}</Text>
                </TouchableOpacity>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('stockLabel', language)}: {item.stockQuantity} • {t(item.isAvailable ? 'active' : 'inactive', language)}</Text>
                <View style={[styles.prices, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                  <Text style={styles.consumer}>{item.consumerPrice.toFixed(2)} {t('currencyEGP', language)}</Text>
                  <Text style={styles.pharmacist}>{item.pharmacistPrice.toFixed(2)} {t('currencyEGP', language)}</Text>
                  <Text style={styles.discount}>-{item.discountPercentage}%</Text>
                </View>
              </View>
              <ProductImage uri={item.imageUrl} style={styles.offerImage} />
            </TouchableOpacity>
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.1}
          ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
        />
      )}
    </View>
  );
}
