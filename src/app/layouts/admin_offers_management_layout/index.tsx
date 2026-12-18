import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import { t } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import type { SearchOffer } from '../../models/data_types';
import { useAppState } from '../../state/app_state';
import ProductImage from '../../components/product_image';
import styles from './styles';

type OfferRow = SearchOffer;
type ProviderTypeFilter = 'all' | 'store' | 'manufacturer';
type StockFilter = 'all' | 'available' | 'low_stock' | 'out_of_stock';
type AvailabilityFilter = 'all' | 'active' | 'inactive';
type SortMode = 'updated' | 'name' | 'priceAsc' | 'priceDesc' | 'discount' | 'stockAsc' | 'stockDesc';

export default function AdminOffersManagementLayout({ onBack, onProviderSelected, onAddOffer, onImportOffers, onOfferSelected, refreshVersion: externalRefreshVersion = 0 }: { onBack: () => void; onProviderSelected: (providerId: string) => void; onAddOffer: () => void; onImportOffers: () => void; onOfferSelected: (providerId: string, productId: string) => void; refreshVersion?: number }) {
  const { language } = useAppState();
  const [offers, setOffers] = useState<OfferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [providerType, setProviderType] = useState<ProviderTypeFilter>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [sortExplicit, setSortExplicit] = useState(false);
  const [tooBroad, setTooBroad] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const requestInFlight = useRef(false);
  const requestIdRef = useRef(0);
  const database = iocContainer.getDatabase();
  const PAGE_SIZE = 25;
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const filters = { search: debouncedQuery, providerType, stock: stockFilter, availability: availabilityFilter, sortMode, sortExplicit };

  // Any change to search, filters, sort, or refresh restarts from the first page.
  useEffect(() => {
    let active = true;
    const requestId = ++requestIdRef.current;
    requestInFlight.current = true;
    setLoading(true); setLoadingMore(false); setError(false); setOffset(0); setHasMore(true); setOffers([]); setTooBroad(false);
    database.searchAdminProviderOffersAsync(filters, 0, PAGE_SIZE)
      .then((page) => {
        if (!active) return;
        setOffers(page.offers);
        setTooBroad(page.queryTooBroad === true);
        setOffset(page.nextOffset);
        setHasMore(page.hasMore);
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => {
        if (requestId === requestIdRef.current) {
          requestInFlight.current = false;
          if (active) setLoading(false);
        }
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [database, refreshVersion, externalRefreshVersion, debouncedQuery, providerType, stockFilter, availabilityFilter, sortMode, sortExplicit]);

  const loadMore = async () => {
    if (loading || loadingMore || !hasMore || requestInFlight.current) return;
    requestInFlight.current = true;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    try {
      const page = await database.searchAdminProviderOffersAsync(filters, offset, PAGE_SIZE);
      if (requestId !== requestIdRef.current) return;
      setOffers((current) => {
        const keys = new Set(current.map((offer) => `${offer.providerId}:${offer.productId}`));
        return [...current, ...page.offers.filter((offer) => !keys.has(`${offer.providerId}:${offer.productId}`))];
      });
      setOffset(page.nextOffset);
      setHasMore(page.hasMore);
    } catch {
      if (requestId === requestIdRef.current) setError(true);
    } finally {
      if (requestId === requestIdRef.current) {
        requestInFlight.current = false;
        setLoadingMore(false);
      }
    }
  };

  const refresh = () => setRefreshVersion((value) => value + 1);

  const clearFilters = () => { setQuery(''); setProviderType('all'); setStockFilter('all'); setAvailabilityFilter('all'); setSortMode('updated'); setSortExplicit(false); };
  const activeFilterCount = (providerType !== 'all' ? 1 : 0) + (stockFilter !== 'all' ? 1 : 0) + (availabilityFilter !== 'all' ? 1 : 0) + (query.trim() ? 1 : 0) + (sortMode !== 'updated' ? 1 : 0);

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

      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput
            value={query}
            onChangeText={setQuery}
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
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'updated' && styles.filterActive]} onPress={() => { setSortMode('updated'); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === 'updated' && styles.filterTextActive]}>{isArabic ? 'الأحدث تحديثًا' : 'Recently updated'}</Text></TouchableOpacity>
          {([['name', 'sortName'], ['priceAsc', 'lowestPrice'], ['priceDesc', 'highestPrice'], ['discount', 'discount'], ['stockAsc', 'lowestStock'], ['stockDesc', 'highestStock']] as const).map(([mode, label]) => (
            <TouchableOpacity key={mode} style={[styles.sortFilter, sortMode === mode && styles.filterActive]} onPress={() => { setSortMode(mode); setSortExplicit(true); }}><Text style={[styles.filterText, sortMode === mode && styles.filterTextActive]}>{t(label, language)}</Text></TouchableOpacity>
          ))}
        </View>
      </FilterPanel>

      {activeFilterCount > 0 ? <TouchableOpacity style={styles.clearButton} onPress={clearFilters}><Text style={[styles.clearText, { textAlign, writingDirection: textDirection }]}>{t('clearFiltersCount', language, { count: activeFilterCount })}</Text></TouchableOpacity> : null}

      {loading && offers.length === 0 ? (
        <Text style={[styles.message, { textAlign, writingDirection: textDirection }]}>{t('loadingEllipsis', language)}</Text>
      ) : error && offers.length === 0 ? (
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
          refreshing={false}
          onRefresh={refresh}
          ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="pricetag-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{tooBroad ? (isArabic ? 'البحث واسع جدًا. اكتب 3 أحرف على الأقل.' : 'Search is too broad. Type at least 3 characters.') : (isArabic ? 'لا توجد عروض.' : 'No offers found.')}</Text></View>}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onOfferSelected(item.providerId, item.productId)} activeOpacity={0.8}>
              <View style={styles.icon}><Ionicons name="pricetag-outline" size={22} color="#208AEF" /></View>
              <View style={styles.info}>
                <Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{isArabic && item.arabicName ? item.arabicName : item.productName}</Text>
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
