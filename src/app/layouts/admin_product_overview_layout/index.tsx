import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import ProductImage from '../../components/product_image';
import type { Product } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { getStockStatus } from '../../models/database';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache, writeLayoutCache } from '../../state/layout_cache';
import { getLocalizedCategoryName } from '../../utils/category_localization';
import { lt } from '../../utils/localization';
import styles from './styles';

export default function AdminProductOverviewLayout({ onBack, onProductSelected, initialStockFilter }: { onBack: () => void; onProductSelected: (product: Product) => void; initialStockFilter?: 'all' | 'available' | 'low_stock' | 'out_of_stock' }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const database = iocContainer.getDatabase();
  const [query, setQuery] = useState('');
  const [providerType, setProviderType] = useState<'all' | 'store' | 'manufacturer'>('all');
  const [categoryId, setCategoryId] = useState<'all' | string>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low_stock' | 'out_of_stock'>(initialStockFilter ?? 'all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortMode, setSortMode] = useState<'name' | 'priceAsc' | 'priceDesc' | 'discount' | 'stockAsc' | 'stockDesc'>('name');
  const [sortExplicit, setSortExplicit] = useState(false);
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [storeNames, setStoreNames] = useState<Record<string, string>>({});
  const [manufacturerNames, setManufacturerNames] = useState<Record<string, string>>({});
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [tooBroad, setTooBroad] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [offset, setOffset] = useState(0);
  const requestInFlight = useRef(false);
  const requestIdRef = useRef(0);
  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const filters = { search: debouncedQuery, category: categoryId, providerType, stock: stockFilter, availability: availabilityFilter, sortMode, sortExplicit };
  const productCacheKey = `admin:products:query=${encodeURIComponent(debouncedQuery)}:category=${categoryId}:provider=${providerType}:stock=${stockFilter}:availability=${availabilityFilter}:sort=${sortMode}:${sortExplicit}:size=25`;
  const productCache = useLazyLayoutCache<{ products: Product[]; categories: import('../../models/data_types').Specialty[]; storeNames: Record<string,string>; manufacturerNames: Record<string,string>; tooBroad: boolean; nextOffset: number; hasMore: boolean }>(
    productCacheKey,
    async () => {
      const page = await database.getAdminProductOverviewAsync(0, filters, 25);
      return { products: page.products, categories: page.categories, storeNames: page.storeNames, manufacturerNames: page.manufacturerNames, tooBroad: page.queryTooBroad === true, nextOffset: page.nextOffset, hasMore: page.hasMore };
    },
    { scope: accountScope, layoutId: 'admin:product-overview' },
  );

  useEffect(() => {
    setLoading(productCache.loading); setLoadingMore(false);
    if (productCache.error) setError(t('unableLoadProductOverviewFallback', language));
    else setError('');
    if (productCache.data) {
      setSpecialties(productCache.data.categories);
      setStoreNames(productCache.data.storeNames);
      setManufacturerNames(productCache.data.manufacturerNames);
      setProducts(productCache.data.products);
      setTooBroad(productCache.data.tooBroad);
      setOffset(productCache.data.nextOffset);
      setHasMore(productCache.data.hasMore);
    }
  }, [productCache.loading, productCache.error, productCache.data, language]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadMore = async () => {
    if (loading || loadingMore || !hasMore || requestInFlight.current) return;
    requestInFlight.current = true;
    const requestId = requestIdRef.current;
    setLoadingMore(true); setError('');
    try {
      const page = await database.getAdminProductOverviewAsync(offset, {
        search: debouncedQuery,
        category: categoryId,
        providerType,
        stock: stockFilter,
        availability: availabilityFilter,
        sortMode,
        sortExplicit,
      }, 25);
      if (requestId !== requestIdRef.current) return;
      setProducts((current) => {
        const keys = new Set(current.map((product) => `${product.sellerId}:${product.id}`));
        const accumulated = [...current, ...page.products.filter((product) => !keys.has(`${product.sellerId}:${product.id}`))];
        void writeLayoutCache(`${accountScope}:${productCacheKey}`, {
          products: accumulated,
          categories: page.categories,
          storeNames: page.storeNames,
          manufacturerNames: page.manufacturerNames,
          tooBroad,
          nextOffset: page.nextOffset,
          hasMore: page.hasMore,
        });
        return accumulated;
      });
      setOffset(page.nextOffset);
      setHasMore(page.hasMore);
      setSpecialties(page.categories);
      setStoreNames(page.storeNames);
      setManufacturerNames(page.manufacturerNames);
    } catch (caught) {
      if (requestId === requestIdRef.current) setError(caught instanceof Error ? caught.message : t('unableLoadProductOverviewFallback', language));
    } finally {
      if (requestId === requestIdRef.current) {
        requestInFlight.current = false;
        setLoadingMore(false);
      }
    }
  };

  const providerName = (product: Product) => {
    if (product.sellerType === 'store') return storeNames[product.sellerId] ?? t('unknownStore', language);
    return manufacturerNames[product.sellerId] ?? t('unknownManufacturer', language);
  };

  const filteredProducts = useMemo(() => products, [products]);

  const clearFilters = () => { setQuery(''); setProviderType('all'); setCategoryId('all'); setStockFilter('all'); setAvailabilityFilter('all'); setSortMode('name'); setSortExplicit(false); };
  const activeFilterCount = (providerType !== 'all' ? 1 : 0) + (categoryId !== 'all' ? 1 : 0) + (stockFilter !== 'all' ? 1 : 0) + (availabilityFilter !== 'all' ? 1 : 0) + (query.trim() ? 1 : 0) + (sortMode !== 'name' ? 1 : 0);

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('productOverview', language)}</Text><View style={styles.headerSpace} /></View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput
            value={query}
            onChangeText={(value) => {
              setQuery(value);
              setLoading(true);
              setError('');
              setProducts([]);
            }}
            placeholder={t('searchProductDosage', language)}
            placeholderTextColor="#94A3B8"
            style={[styles.searchInput, { textAlign, writingDirection: textDirection }]}
          />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>

      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={clearFilters} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'store', 'manufacturer'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, providerType === filter && styles.filterActive]} onPress={() => setProviderType(filter)}><Text style={[styles.filterText, providerType === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{filter === 'all' ? t('allProviders', language) : filter === 'store' ? t('stores', language) : t('manufacturers', language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'available', 'low_stock', 'out_of_stock'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, stockFilter === filter && styles.filterActive]} onPress={() => setStockFilter(filter)}><Text style={[styles.filterText, stockFilter === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{filter === 'all' ? t('allStock', language) : filter === 'available' ? t('available', language) : filter === 'low_stock' ? t('lowStock', language) : t('outOfStock', language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'active', 'inactive'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, availabilityFilter === filter && styles.filterActive]} onPress={() => setAvailabilityFilter(filter)}><Text style={[styles.filterText, availabilityFilter === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{t(filter, language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'name' && styles.filterActive]} onPress={() => { setSortMode('name'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'name' && styles.filterTextActive]}>{t('sortName', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'priceAsc' && styles.filterActive]} onPress={() => { setSortMode('priceAsc'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'priceAsc' && styles.filterTextActive]}>{t('lowestPrice', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'priceDesc' && styles.filterActive]} onPress={() => { setSortMode('priceDesc'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'priceDesc' && styles.filterTextActive]}>{t('highestPrice', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'discount' && styles.filterActive]} onPress={() => { setSortMode('discount'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'discount' && styles.filterTextActive]}>{t('discount', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'stockAsc' && styles.filterActive]} onPress={() => { setSortMode('stockAsc'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'stockAsc' && styles.filterTextActive]}>{t('lowestStock', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'stockDesc' && styles.filterActive]} onPress={() => { setSortMode('stockDesc'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'stockDesc' && styles.filterTextActive]}>{t('highestStock', language)}</Text></TouchableOpacity>
        </View>
        <View style={[styles.categoryRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', ...specialties.map((item) => item.legacyId ?? item.id)] as const).map((id) => { const specialty = specialties.find((item) => item.id === id || item.legacyId === id); return <TouchableOpacity key={id} style={[styles.categoryFilter, categoryId === id && styles.categoryFilterActive]} onPress={() => setCategoryId(id)}><Text style={[styles.categoryText, categoryId === id && styles.categoryTextActive, { textAlign, writingDirection: textDirection }]}>{id === 'all' ? t('allCategories', language) : getLocalizedCategoryName(specialty?.legacyId ?? specialty?.id ?? id, language, specialty?.name ?? id)}</Text></TouchableOpacity>; })}</View>
      </FilterPanel>

      {activeFilterCount > 0 ? <TouchableOpacity style={styles.clearButton} onPress={clearFilters}><Text style={[styles.clearText, { textAlign, writingDirection: textDirection }]}>{t('clearFiltersCount', language, { count: activeFilterCount })}</Text></TouchableOpacity> : null}
      {loading && products.length === 0 ? <View style={styles.contentLoading}><ActivityIndicator size="small" color="#208AEF" /></View> : null}
      <FlatList
        data={filteredProducts}
        keyExtractor={(product) => `${product.sellerId}:${product.id}`}
        contentContainerStyle={styles.list}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        refreshing={loading && products.length > 0}
        onRefresh={productCache.refresh}
        ListFooterComponent={loadingMore ? <View style={{ paddingVertical: 16, alignItems: 'center' }}><ActivityIndicator color="#208AEF" /></View> : undefined}
        ListEmptyComponent={loading || error ? undefined : <View style={styles.empty}><Ionicons name="cube-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noProductsFound', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{tooBroad ? lt('searchTooBroad', language) : t('tryChangeFilters', language)}</Text></View>}
        renderItem={({ item }: { item: Product }) => (
          <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onProductSelected(item)} activeOpacity={0.8}>
            <ProductImage uri={item.image} style={styles.productImage} />
            <View style={styles.info}>
              <Text style={[styles.fieldLabel, { textAlign }]}>{t('englishProductName', language)}</Text>
              <Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{item.name}</Text>
              <Text style={[styles.fieldLabel, { textAlign }]}>{t('arabicProductName', language)}</Text>
              <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.arabicName || '—'}</Text>
              <Text style={[styles.fieldLabel, { textAlign }]}>{t('strength', language)}</Text>
              <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.strength || '—'}</Text>
              <Text style={[styles.fieldLabel, { textAlign }]}>{t('usesLabel', language)}</Text>
              <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.uses || '—'}</Text>
              <Text style={[styles.fieldLabel, { textAlign }]}>{t('categoryLabel', language)}</Text>
              <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{getLocalizedCategoryName(item.specialtyId, language, specialties.find((category) => category.id === item.specialtyId || category.legacyId === item.specialtyId)?.name ?? item.specialtyId)}</Text>
            </View>
          </TouchableOpacity>
        )} />
      {error ? <View style={styles.empty}><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('unableLoadProducts', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{error}</Text><TouchableOpacity style={styles.clearButton} onPress={productCache.refresh}><Text style={styles.clearText}>{t('retry', language)}</Text></TouchableOpacity></View> : null}
    </View>
  );
}
