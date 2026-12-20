import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import AppHeader from '../../components/app_header';
import ProductCard from '../../components/product_card';
import { iocContainer } from '../../models/ioc_container';
import type { SearchOffer } from '../../models/data_types';
import { ProducerType, type Product } from '../../models/data_types';
import { useAppState } from '../../state/app_state';
import { t, type LanguageCode } from '../../i18n';
import styles from './styles';

const PAGE_SIZE = 25;

const normalizeCategory = (value: string) => value
  .trim()
  .toLowerCase()
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ');

const findCosmeticsCategory = (categories: import('../../models/data_types').Specialty[]) => {
  const candidates = new Set([
    'beauty',
    'cosmetics',
    'cosmetic',
    'beauty products',
    'cosmetics and personal care',
    'الجمال',
    'مستحضرات التجميل',
    'مستحضرات تجميل',
  ]);
  return categories.find((category) => candidates.has(normalizeCategory(category.name)))
    ?? categories.find((category) => normalizeCategory(category.name).includes('cosmetic'))
    ?? categories.find((category) => normalizeCategory(category.name).includes('beauty'));
};

export default function BeautyProductsLayout({ language, onBack, onProductSelected }: { language: LanguageCode; onBack: () => void; onProductSelected: (productId: string) => void }) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct, offerInvalidationVersion } = useAppState();
  const [offers, setOffers] = useState<SearchOffer[]>([]);
  const [cosmeticsCategory, setCosmeticsCategory] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const categoryRequestIdRef = useRef(0);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    let active = true;
    const requestId = ++categoryRequestIdRef.current;
    const resolveCategory = async () => {
      try {
        setLoading(true);
        setError(false);
        const categories = await database.getProductCategoriesAsync();
        if (!active || requestId !== categoryRequestIdRef.current) return;
        const category = findCosmeticsCategory(categories);
        setCosmeticsCategory(category?.id ?? null);
        setOffset(0);
        if (!category) {
          setOffers([]);
          setHasMore(false);
          setLoading(false);
        }
      } catch (caught) {
        if (__DEV__) console.error('[DIAG][cosmetics] category resolve failed', { reason: caught instanceof Error ? caught.message : String(caught) });
        if (active && requestId === categoryRequestIdRef.current) {
          setError(true);
          setLoading(false);
        }
      }
    };
    void resolveCategory();
    return () => { active = false; };
  }, [database, refreshVersion, offerInvalidationVersion]);

  useEffect(() => {
    if (!cosmeticsCategory) return;
    let active = true;
    const load = async () => {
      if (offset > 0 && inFlightRef.current) return;
      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      try {
        const page = await database.getCategoryOffersAsync(cosmeticsCategory, offset, PAGE_SIZE);
        if (!active || requestId !== requestIdRef.current) return;
        setOffers((current) => offset === 0
          ? page.offers
          : [...current, ...page.offers.filter((offer) => !current.some((existing) => existing.providerId === offer.providerId && existing.productId === offer.productId))]);
        setHasMore(page.hasMore);
      } catch (caught) {
        if (__DEV__) console.error('[DIAG][cosmetics] offer load failed', { category: cosmeticsCategory, offset, reason: caught instanceof Error ? caught.message : String(caught) });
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
  }, [database, cosmeticsCategory, offset, refreshVersion, offerInvalidationVersion]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(false);
    setRefreshVersion((value) => value + 1);
  };

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t('beautyProducts', language)} />
      {loading ? <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('beautyLoading', language)}</Text> : null}
      {error ? (
        <View>
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('unableLoadBeautyProducts', language)}</Text>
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
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('beautyEmpty', language)}</Text>
        ) : undefined}
        renderItem={({ item }) => {
          const product: Product = {
            id: item.productId,
            name: language === 'ar' && item.arabicName ? item.arabicName : item.productName,
            description: item.description,
            specialtyId: item.category ?? cosmeticsCategory ?? 'beauty',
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
                cartQuantity={cartItem?.quantity ?? 0}
                maxQuantity={item.stockQuantity}
                isFavorite={favoriteProducts.includes(item.productId)}
                onPress={() => onProductSelected(item.productId)}
                onAddToCart={() => addToCart(item.providerId, item.productId, 1)}
                onIncreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 0) + 1)}
                onDecreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 1) - 1)}
                onToggleFavorite={() => toggleFavoriteProduct(item.productId)}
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
