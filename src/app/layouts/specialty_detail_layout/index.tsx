import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import AppHeader from '../../components/app_header';
import ProductCard from '../../components/product_card';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import type { SearchOffer } from '../../models/data_types';
import { ProducerType, type Product } from '../../models/data_types';
import { t, type LanguageCode } from '../../i18n';
import { getLocalizedCategoryName } from '../../utils/category_localization';
import styles from './styles';

const PAGE_SIZE = 25;

export default function SpecialtyDetailLayout({ specialtyId, language, onBack, onProductSelected }: { specialtyId: string; language: LanguageCode; onBack: () => void; onProductSelected: (productId: string) => void }) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, offerInvalidationVersion } = useAppState();
  const [offers, setOffers] = useState<SearchOffer[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (offset > 0 && inFlightRef.current) return;
      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      try {
        const page = await database.getCategoryOffersAsync(specialtyId, offset, PAGE_SIZE);
        if (!active || requestId !== requestIdRef.current) return;
        setOffers((current) => offset === 0
          ? page.offers
          : [...current, ...page.offers.filter((offer) => !current.some((existing) => existing.providerId === offer.providerId && existing.productId === offer.productId))]);
        setHasMore(page.hasMore);
      } catch {
        if (active && requestId === requestIdRef.current) setError(true);
      } finally {
        if (active && requestId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
          inFlightRef.current = false;
        }
      }
    };
    void load();
    return () => { active = false; };
  }, [database, specialtyId, offset, refreshVersion, offerInvalidationVersion]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(false);
    setRefreshVersion((value) => value + 1);
  };

  const title = getLocalizedCategoryName(specialtyId, language, specialtyId);

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={title} />
      {loading ? <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('loading', language)}</Text> : null}
      {error ? (
        <View>
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('unableLoadSpecialty', language)}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={refresh}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity>
        </View>
      ) : null}
      <FlatList
        data={offers}
        keyExtractor={(item) => `${item.providerId}:${item.productId}`}
        refreshing={loading && offers.length > 0}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        contentContainerStyle={styles.listContent}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
        ListEmptyComponent={!loading && !error ? (
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('noMatchingProductsFound', language)}</Text>
        ) : undefined}
        renderItem={({ item }) => {
          const product: Product = {
            id: item.productId,
            name: language === 'ar' && item.arabicName ? item.arabicName : item.productName,
            description: item.description,
            specialtyId: item.category ?? specialtyId,
            sellerType: item.providerType === 'manufacturer' ? ProducerType.Manufacturer : ProducerType.Store,
            sellerId: item.providerId,
            manufacturer: item.providerName,
            barcode: item.barcode,
            dosage: item.dosage,
            packageSize: item.packageSize,
            variant: item.strength,
            consumerPrice: item.consumerPrice,
            discountPercentage: item.discountPercentage,
            pharmacyPriceAfterDiscount: item.pharmacistPrice,
            stockQuantity: item.stockQuantity,
            isAvailable: item.isAvailable,
            activeIngredientIds: item.activeIngredientIds,
          };

          const cartItem = cart.find((entry) => entry.sellerId === item.providerId && entry.productId === item.productId);

          return (
            <View style={styles.cardWrapper}>
              <ProductCard
                language={language}
                product={product}
                manufacturerName={item.providerName}
                showStore={false}
                onPress={() => onProductSelected(item.productId)}
                onAddToCart={() => addToCart(item.providerId, item.productId, 1)}
                onIncreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 0) + 1)}
                onDecreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 1) - 1)}
              />
              <Text style={[styles.providerLine, { writingDirection: textDirection }]}>
                {item.providerName} • {t(item.providerType === 'store' ? 'stores' : 'manufacturers', language)}
              </Text>
            </View>
          );
        }}
      />
    </View>
  );
}
