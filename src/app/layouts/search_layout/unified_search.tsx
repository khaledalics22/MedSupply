import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import ProductCard from '../../components/product_card';
import SearchBar from '../../components/search_bar';
import { t, type LanguageCode } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import type { AlternativeSearchProduct, CatalogSearchProduct, SearchOffer } from '../../models/data_types';
import { ProducerType, type Product } from '../../models/data_types';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export type SearchMode = 'offers' | 'products' | 'alternatives';

export type UnifiedSearchProps = {
  language: LanguageCode;
  initialMode?: SearchMode;
  initialQuery?: string;
  initialSourceProduct?: CatalogSearchProduct | null;
  onModeChange?: (mode: SearchMode) => void;
  onQueryChange?: (query: string) => void;
  onSourceProductChange?: (product: CatalogSearchProduct | null) => void;
  onProductSelected?: (productId: string) => void;
};

const database = iocContainer.getDatabase();
const PAGE_SIZE = 25;

export default function UnifiedSearch({
  language,
  initialMode = 'offers',
  initialQuery = '',
  initialSourceProduct = null,
  onModeChange,
  onQueryChange,
  onSourceProductChange,
  onProductSelected,
}: UnifiedSearchProps) {
  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [sourceProduct, setSourceProduct] = useState<CatalogSearchProduct | null>(initialSourceProduct);
  const [offers, setOffers] = useState<SearchOffer[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<CatalogSearchProduct[]>([]);
  const [alternatives, setAlternatives] = useState<AlternativeSearchProduct[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [queryTooBroad, setQueryTooBroad] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct, offerInvalidationVersion } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setSourceProduct(initialSourceProduct);
  }, [initialSourceProduct]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (offset > 0 && inFlightRef.current) return;
      if (mode === 'alternatives' && !sourceProduct) {
        if (!debouncedQuery) {
          setCatalogProducts([]);
          setAlternatives([]);
          setHasMore(false);
          setLoading(false);
          setError(false);
          return;
        }
      }

      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      setQueryTooBroad(false);

      try {
        let nextOffers: SearchOffer[] | null = null;
        let nextCatalog: CatalogSearchProduct[] | null = null;
        let nextAlternatives: AlternativeSearchProduct[] | null = null;
        let nextHasMore = false;
        let nextQueryTooBroad = false;

        if (mode === 'offers') {
          const page = await database.searchEligibleOffersAsync(debouncedQuery, offset, PAGE_SIZE);
          nextOffers = page.offers;
          nextHasMore = page.hasMore;
          nextQueryTooBroad = page.queryTooBroad === true;
        } else if (mode === 'products') {
          const page = await database.searchCatalogProductsAsync(debouncedQuery, offset, PAGE_SIZE);
          nextCatalog = page.products;
          nextHasMore = page.hasMore;
          nextQueryTooBroad = page.queryTooBroad === true;
        } else if (sourceProduct) {
          const page = await database.searchProductAlternativesAsync(sourceProduct.id, offset, PAGE_SIZE);
          nextAlternatives = page.products;
          nextHasMore = page.hasMore;
        } else {
          const page = await database.searchCatalogProductsAsync(debouncedQuery, offset, PAGE_SIZE);
          nextCatalog = page.products;
          nextHasMore = page.hasMore;
          nextQueryTooBroad = page.queryTooBroad === true;
        }

        if (!active || requestId !== requestIdRef.current) return;
        setQueryTooBroad(nextQueryTooBroad);
        if (nextQueryTooBroad) {
          setOffers([]);
          setCatalogProducts([]);
          setAlternatives([]);
          setHasMore(false);
        } else if (mode === 'offers') {
          setOffers((current) => offset === 0 ? (nextOffers ?? []) : [...current, ...(nextOffers ?? []).filter((item) => !current.some((existing) => existing.providerId === item.providerId && existing.productId === item.productId))]);
        } else if (mode === 'products' || (mode === 'alternatives' && !sourceProduct)) {
          setCatalogProducts((current) => offset === 0 ? (nextCatalog ?? []) : [...current, ...(nextCatalog ?? []).filter((item) => !current.some((existing) => existing.id === item.id))]);
        } else {
          setAlternatives((current) => offset === 0 ? (nextAlternatives ?? []) : [...current, ...(nextAlternatives ?? []).filter((item) => !current.some((existing) => existing.id === item.id))]);
        }
        setHasMore(nextHasMore);
      } catch (caught) {
        if (__DEV__) {
          console.error('[DIAG][search-center] load failed', {
            mode,
            query: debouncedQuery,
            sourceProductId: sourceProduct?.id ?? null,
            reason: caught instanceof Error ? caught.message : String(caught),
          });
        }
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
  }, [database, mode, debouncedQuery, offset, sourceProduct, refreshVersion, offerInvalidationVersion]);

  const changeMode = (nextMode: SearchMode) => {
    setMode(nextMode);
    setOffset(0);
    setOffers([]);
    setCatalogProducts([]);
    setAlternatives([]);
    setHasMore(false);
    setError(false);
    setQueryTooBroad(false);
    onModeChange?.(nextMode);
  };

  const changeQuery = (value: string) => {
    setQuery(value);
    setQueryTooBroad(false);
    onQueryChange?.(value);
  };

  const clearSearch = () => {
    setQuery('');
    setDebouncedQuery('');
    setOffset(0);
    setOffers([]);
    setCatalogProducts([]);
    setAlternatives([]);
    setSourceProduct(null);
    setHasMore(false);
    setError(false);
    setQueryTooBroad(false);
    onQueryChange?.('');
    onSourceProductChange?.(null);
  };

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(false);
    setRefreshVersion((value) => value + 1);
  };

  const openAlternatives = (product: CatalogSearchProduct) => {
    setSourceProduct(product);
    setCatalogProducts([]);
    setAlternatives([]);
    setOffset(0);
    setMode('alternatives');
    onModeChange?.('alternatives');
    onSourceProductChange?.(product);
  };

  const offerToCatalogProduct = (offer: SearchOffer): CatalogSearchProduct => ({
    id: offer.productId,
    name: offer.productName,
    arabicName: offer.arabicName,
    description: offer.description,
    dosage: offer.dosage,
    strength: offer.strength,
    packageSize: offer.packageSize,
    barcode: offer.barcode,
    uses: offer.uses,
    certification: offer.certification,
    category: offer.category,
    activeIngredientIds: offer.activeIngredientIds,
    activeIngredientNames: offer.activeIngredientNames,
    availableOfferCount: 1,
    availableOffers: [{
      providerId: offer.providerId,
      providerName: offer.providerName,
      providerType: offer.providerType,
      consumerPrice: offer.consumerPrice,
      discountPercentage: offer.discountPercentage,
      pharmacistPrice: offer.pharmacistPrice,
      stockQuantity: offer.stockQuantity,
      isAvailable: offer.isAvailable,
    }],
  });

  const placeholder = mode === 'offers'
    ? t('searchProducts', language)
    : mode === 'products'
      ? t('searchProductDosage', language)
      : t('searchProducts', language);

  const modeTabs: { key: SearchMode; label: string }[] = [
    { key: 'offers', label: t('offersManagement', language) },
    { key: 'products', label: t('products', language) },
    { key: 'alternatives', label: t('similarProducts', language) },
  ];

  const renderCatalogProduct = ({ item }: { item: CatalogSearchProduct }) => {
    const firstOffer = item.availableOffers[0];
    const product: Product = {
      id: item.id,
      name: isArabic && item.arabicName ? item.arabicName : item.name,
      description: item.description,
      specialtyId: item.category ?? 'general',
      sellerType: firstOffer?.providerType === 'manufacturer' ? ProducerType.Manufacturer : ProducerType.Store,
      sellerId: firstOffer?.providerId ?? '',
      manufacturer: firstOffer?.providerName,
      barcode: item.barcode,
      dosage: item.dosage,
      packageSize: item.packageSize,
      variant: item.strength,
      consumerPrice: firstOffer?.consumerPrice ?? 0,
      discountPercentage: firstOffer?.discountPercentage ?? 0,
      pharmacyPriceAfterDiscount: firstOffer?.pharmacistPrice ?? 0,
      stockQuantity: firstOffer?.stockQuantity ?? null,
      isAvailable: item.availableOfferCount > 0,
      activeIngredientIds: item.activeIngredientIds,
    };
    const cartItem = cart.find((entry) => entry.sellerId === firstOffer?.providerId && entry.productId === item.id);

    return (
      <View>
        <ProductCard
          language={language}
          product={product}
          manufacturerName={firstOffer?.providerName}
          showStore={item.availableOfferCount > 0}
          cartQuantity={cartItem?.quantity ?? 0}
          maxQuantity={firstOffer?.stockQuantity}
          isFavorite={favoriteProducts.includes(item.id)}
          onPress={() => onProductSelected?.(item.id)}
          onAddToCart={item.availableOfferCount > 0 ? () => addToCart(firstOffer?.providerId ?? '', item.id, 1) : undefined}
          onIncreaseQuantity={item.availableOfferCount > 0 ? () => updateQuantity(firstOffer?.providerId ?? '', item.id, (cartItem?.quantity ?? 0) + 1) : undefined}
          onDecreaseQuantity={item.availableOfferCount > 0 ? () => updateQuantity(firstOffer?.providerId ?? '', item.id, (cartItem?.quantity ?? 1) - 1) : undefined}
          onToggleFavorite={() => toggleFavoriteProduct(item.id)}
        />
        {item.availableOfferCount === 0 ? (
          <Text style={[styles.noOffers, { textAlign, writingDirection: textDirection }]}>{t('noOffersFound', language)}</Text>
        ) : (
          <Text style={[styles.offerCount, { textAlign, writingDirection: textDirection }]}>{item.availableOfferCount} {t('offersManagement', language)}</Text>
        )}
        <TouchableOpacity style={styles.alternativesButton} onPress={() => openAlternatives(item)}>
          <Ionicons name="git-compare-outline" size={16} color="#208AEF" />
          <Text style={[styles.alternativesButtonText, { writingDirection: textDirection }]}>{t('similarProducts', language)}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderOffer = ({ item }: { item: SearchOffer }) => {
    const product: Product = {
      id: item.productId,
      name: isArabic && item.arabicName ? item.arabicName : item.productName,
      description: item.description,
      specialtyId: item.category ?? 'general',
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
      <View>
        <ProductCard
          language={language}
          product={product}
          manufacturerName={item.providerType === 'manufacturer' ? item.providerName : undefined}
          showStore={item.providerType === 'store'}
          cartQuantity={cartItem?.quantity ?? 0}
          maxQuantity={item.stockQuantity}
          isFavorite={favoriteProducts.includes(item.productId)}
          onPress={() => onProductSelected?.(item.productId)}
          onAddToCart={() => addToCart(item.providerId, item.productId, 1)}
          onIncreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 0) + 1)}
          onDecreaseQuantity={() => updateQuantity(item.providerId, item.productId, (cartItem?.quantity ?? 1) - 1)}
          onToggleFavorite={() => toggleFavoriteProduct(item.productId)}
        />
        <Text style={[styles.providerLine, { textAlign, writingDirection: textDirection }]}>{item.providerName} • {t(item.providerType === 'store' ? 'stores' : 'manufacturers', language)}</Text>
        <TouchableOpacity style={styles.alternativesButton} onPress={() => openAlternatives(offerToCatalogProduct(item))}>
          <Ionicons name="git-compare-outline" size={16} color="#208AEF" />
          <Text style={[styles.alternativesButtonText, { writingDirection: textDirection }]}>{t('similarProducts', language)}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderAlternative = ({ item }: { item: AlternativeSearchProduct }) => renderCatalogProduct({ item });

  const data = mode === 'offers'
    ? offers
    : mode === 'products'
      ? catalogProducts
      : sourceProduct
        ? alternatives
        : catalogProducts;

  const keyExtractor = (item: SearchOffer | CatalogSearchProduct | AlternativeSearchProduct) =>
    'providerId' in item ? `${item.providerId}:${item.productId}` : item.id;

  return (
    <View style={[styles.container, { direction: isArabic ? 'rtl' : 'ltr' }]}>
      <View style={styles.header}>
        <View style={[styles.modeRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          {modeTabs.map((tab) => (
            <TouchableOpacity key={tab.key} style={[styles.modeButton, mode === tab.key && styles.modeButtonActive]} onPress={() => changeMode(tab.key)}>
              <Text style={[styles.modeButtonText, { writingDirection: textDirection }, mode === tab.key && styles.modeButtonTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <SearchBar value={query} onChangeText={changeQuery} placeholder={placeholder} placeholderTextColor="rgba(255,255,255,0.8)" language={language} />
        {query.length > 0 ? (
          <TouchableOpacity onPress={clearSearch} style={styles.clearSearch}>
            <Text style={[styles.clearSearchText, { writingDirection: textDirection }]}>{t('clear', language)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {mode === 'alternatives' && sourceProduct ? (
        <View style={styles.sourceCard}>
          <Text style={[styles.sourceLabel, { textAlign, writingDirection: textDirection }]}>{t('productDetails', language)}</Text>
          <Text style={[styles.sourceName, { textAlign, writingDirection: textDirection }]}>{isArabic && sourceProduct.arabicName ? sourceProduct.arabicName : sourceProduct.name}</Text>
          <Text style={[styles.sourceMeta, { textAlign, writingDirection: textDirection }]}>{[sourceProduct.activeIngredientNames.join(', '), sourceProduct.strength, sourceProduct.dosage, sourceProduct.packageSize].filter(Boolean).join(' • ')}</Text>
          <TouchableOpacity onPress={() => { setSourceProduct(null); setAlternatives([]); setCatalogProducts([]); setOffset(0); onSourceProductChange?.(null); }}>
            <Text style={[styles.changeSourceText, { writingDirection: textDirection }]}>{t('clear', language)}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('loading', language)}</Text> : null}
      {queryTooBroad ? (
        <Text style={[styles.emptyState, { writingDirection: textDirection }]}>
          {isArabic
            ? 'البحث واسع جدًا. اكتب 3 أحرف على الأقل.'
            : 'Search is too broad. Type at least 3 characters.'}
        </Text>
      ) : null}
      {error ? (
        <View style={styles.errorState}>
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('unableLoadSearchProducts', language)}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={refresh}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity>
        </View>
      ) : null}

      <FlatList
        data={data}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.listContent}
        refreshing={loading && (data as unknown[]).length > 0}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
        ListEmptyComponent={!loading && !error && !queryTooBroad ? (
          <Text style={[styles.emptyState, { writingDirection: textDirection }]}>
            {mode === 'alternatives' && !sourceProduct && !debouncedQuery
              ? t('searchProducts', language)
              : mode === 'alternatives' && sourceProduct
                ? t('similarExistingProducts', language)
                : t('noMatchingProductsFound', language)}
          </Text>
        ) : undefined}
        renderItem={mode === 'offers'
          ? (renderOffer as never)
          : mode === 'alternatives' && sourceProduct
            ? (renderAlternative as never)
            : (renderCatalogProduct as never)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { backgroundColor: APP_HEADER_BACKGROUND, paddingBottom: 8 },
  modeRow: { flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  modeButton: { flexGrow: 1, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center' },
  modeButtonActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  modeButtonText: { color: '#667085', fontSize: 12, fontWeight: '800' },
  modeButtonTextActive: { color: '#208AEF' },
  clearSearch: { alignSelf: 'flex-end', marginHorizontal: 16, paddingVertical: 4 },
  clearSearchText: { color: '#FFFFFF', fontWeight: '800' },
  listContent: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 16, gap: 12 },
  emptyState: { textAlign: 'center', color: '#667085', paddingVertical: 24, paddingHorizontal: 16 },
  errorState: { alignItems: 'center' },
  retryButton: { backgroundColor: '#208AEF', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  retryText: { color: '#FFFFFF', fontWeight: '800' },
  alternativesButton: { height: 42, marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: '#CFE3F8', backgroundColor: APP_SURFACE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  alternativesButtonText: { color: '#208AEF', fontSize: 12, fontWeight: '800' },
  noOffers: { marginTop: 6, color: '#8A94A6', textAlign: 'center', fontSize: 12 },
  offerCount: { marginTop: 6, color: '#16A34A', textAlign: 'center', fontSize: 12, fontWeight: '700' },
  providerLine: { marginTop: 6, color: '#208AEF', textAlign: 'center', fontSize: 12, fontWeight: '700' },
  sourceCard: { marginHorizontal: 12, marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: APP_SURFACE, padding: 12 },
  sourceLabel: { color: '#208AEF', fontSize: 12, fontWeight: '800' },
  sourceName: { color: '#102A43', fontSize: 16, fontWeight: '800', marginTop: 4 },
  sourceMeta: { color: '#667085', fontSize: 12, marginTop: 4 },
  changeSourceText: { color: '#208AEF', fontSize: 12, fontWeight: '800', marginTop: 8 },
});
