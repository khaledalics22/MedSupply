import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import type { Product } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { getStockStatus } from '../../models/database';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { getLocalizedCategoryName } from '../../utils/category_localization';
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
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [storeNames, setStoreNames] = useState<Record<string, string>>({});
  const [manufacturerNames, setManufacturerNames] = useState<Record<string, string>>({});
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        const [specialtyItems, storeItems, manufacturerItems] = await Promise.all([database.getSpecialtiesAsync(), database.getStoresAsync(true), database.getFactoriesAsync(true)]);
        if (!active) return;
        setSpecialties(specialtyItems); setStoreNames(Object.fromEntries(storeItems.map((store) => [store.id, store.name]))); setManufacturerNames(Object.fromEntries(manufacturerItems.map((manufacturer) => [manufacturer.id, manufacturer.name])));
        const [storeProducts, manufacturerProducts] = await Promise.all([Promise.all(storeItems.map((store) => database.getProductsByStoreAsync(store.id))), Promise.all(manufacturerItems.map((manufacturer) => database.getProductsByManufacturerAsync(manufacturer.id)))]);
        if (!active) return;
        const combined = [...storeProducts.flat(), ...manufacturerProducts.flat()];
        setProducts(Array.from(new Map(combined.map((product) => [product.id, product])).values()));
      } catch {
        if (active) setError(t('unableLoadProductOverviewFallback', language));
      } finally { if (active) setLoading(false); }
    };
    void load(); return () => { active = false; };
  }, [database, refreshVersion, language]);

  const providerName = (product: Product) => {
    if (product.sellerType === 'store') return storeNames[product.sellerId] ?? t('unknownStore', language);
    return manufacturerNames[product.sellerId] ?? t('unknownManufacturer', language);
  };

  const filteredProducts = useMemo(() => {
    const normalizedQuery = query.trim().replace(/\s+/g, ' ').toLowerCase();
    const compactQuery = normalizedQuery.replace(/\s+/g, '').replace(/\s/g, '');
    let filtered = products.filter((product) => {
      if (providerType !== 'all' && product.sellerType !== providerType) return false;
      if (categoryId !== 'all') {
        const selectedSpecialty = specialties.find((specialty) => specialty.id === categoryId || specialty.legacyId === categoryId);
        const matchesSpecialty = Boolean(selectedSpecialty && (product.specialtyId === selectedSpecialty.id || (selectedSpecialty.legacyId && product.specialtyId === selectedSpecialty.legacyId))) || product.specialtyId === categoryId;
        if (!matchesSpecialty) return false;
      }
      if (availabilityFilter === 'active' && !product.isAvailable) return false;
      if (availabilityFilter === 'inactive' && product.isAvailable) return false;
      const stockStatus = getStockStatus(product.stockQuantity, product.isAvailable);
      if (stockFilter !== 'all' && stockStatus !== stockFilter) return false;
      if (normalizedQuery) {
        const name = product.name.toLowerCase().replace(/\s+/g, ' ').trim();
        const dosage = (product.dosage ?? '').toLowerCase().replace(/\s+/g, '').trim();
        if (!name.includes(normalizedQuery) && !dosage.includes(compactQuery)) return false;
      }
      return true;
    });
    if (sortMode === 'name') filtered = [...filtered].sort((left, right) => left.name.localeCompare(right.name, language));
    if (sortMode === 'priceAsc') filtered = [...filtered].sort((left, right) => left.pharmacyPriceAfterDiscount - right.pharmacyPriceAfterDiscount);
    if (sortMode === 'priceDesc') filtered = [...filtered].sort((left, right) => right.pharmacyPriceAfterDiscount - left.pharmacyPriceAfterDiscount);
    if (sortMode === 'discount') filtered = [...filtered].sort((left, right) => right.discountPercentage - left.discountPercentage);
    if (sortMode === 'stockAsc') filtered = [...filtered].sort((left, right) => left.stockQuantity - right.stockQuantity);
    if (sortMode === 'stockDesc') filtered = [...filtered].sort((left, right) => right.stockQuantity - left.stockQuantity);
    return filtered;
  }, [query, providerType, categoryId, stockFilter, availabilityFilter, sortMode, products, specialties, language]);

  const clearFilters = () => { setQuery(''); setProviderType('all'); setCategoryId('all'); setStockFilter('all'); setAvailabilityFilter('all'); setSortMode('name'); };
  const activeFilterCount = (providerType !== 'all' ? 1 : 0) + (categoryId !== 'all' ? 1 : 0) + (stockFilter !== 'all' ? 1 : 0) + (availabilityFilter !== 'all' ? 1 : 0) + (query.trim() ? 1 : 0) + (sortMode !== 'name' ? 1 : 0);

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={{ textAlign, writingDirection: textDirection }}>{t('loadingEllipsis', language)}</Text></View>;

  if (error) return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('productOverview', language)}</Text><View style={styles.headerSpace} /></View>
      <View style={styles.empty}><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('unableLoadProducts', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{error}</Text><TouchableOpacity style={styles.clearButton} onPress={() => setRefreshVersion((value) => value + 1)}><Text style={[styles.clearText, { textAlign, writingDirection: textDirection }]}>{t('retry', language)}</Text></TouchableOpacity></View>
    </View>
  );

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('productOverview', language)}</Text><View style={styles.headerSpace} /></View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('searchProductDosage', language)} placeholderTextColor="#94A3B8" style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>

      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={clearFilters} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'store', 'manufacturer'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, providerType === filter && styles.filterActive]} onPress={() => setProviderType(filter)}><Text style={[styles.filterText, providerType === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{filter === 'all' ? t('allProviders', language) : filter === 'store' ? t('stores', language) : t('manufacturers', language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'available', 'low_stock', 'out_of_stock'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, stockFilter === filter && styles.filterActive]} onPress={() => setStockFilter(filter)}><Text style={[styles.filterText, stockFilter === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{filter === 'all' ? t('allStock', language) : t("filter", language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'active', 'inactive'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, availabilityFilter === filter && styles.filterActive]} onPress={() => setAvailabilityFilter(filter)}><Text style={[styles.filterText, availabilityFilter === filter && styles.filterTextActive, { writingDirection: textDirection }]}>{t(filter, language)}</Text></TouchableOpacity>)}</View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'name' && styles.filterActive]} onPress={() => setSortMode('name')}><Text style={[styles.filterText, sortMode === 'name' && styles.filterTextActive]}>{t('sortName', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'priceAsc' && styles.filterActive]} onPress={() => setSortMode('priceAsc')}><Text style={[styles.filterText, sortMode === 'priceAsc' && styles.filterTextActive]}>{t('lowestPrice', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'priceDesc' && styles.filterActive]} onPress={() => setSortMode('priceDesc')}><Text style={[styles.filterText, sortMode === 'priceDesc' && styles.filterTextActive]}>{t('highestPrice', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'discount' && styles.filterActive]} onPress={() => setSortMode('discount')}><Text style={[styles.filterText, sortMode === 'discount' && styles.filterTextActive]}>{t('discount', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'stockAsc' && styles.filterActive]} onPress={() => setSortMode('stockAsc')}><Text style={[styles.filterText, sortMode === 'stockAsc' && styles.filterTextActive]}>{t('lowestStock', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.sortFilter, sortMode === 'stockDesc' && styles.filterActive]} onPress={() => setSortMode('stockDesc')}><Text style={[styles.filterText, sortMode === 'stockDesc' && styles.filterTextActive]}>{t('highestStock', language)}</Text></TouchableOpacity>
        </View>
        <View style={[styles.categoryRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', ...specialties.map((item) => item.legacyId ?? item.id)] as const).map((id) => { const specialty = specialties.find((item) => item.id === id || item.legacyId === id); return <TouchableOpacity key={id} style={[styles.categoryFilter, categoryId === id && styles.categoryFilterActive]} onPress={() => setCategoryId(id)}><Text style={[styles.categoryText, categoryId === id && styles.categoryTextActive, { textAlign, writingDirection: textDirection }]}>{id === 'all' ? t('allCategories', language) : getLocalizedCategoryName(specialty?.legacyId ?? specialty?.id ?? id, language, specialty?.name ?? id)}</Text></TouchableOpacity>; })}</View>
      </FilterPanel>

      {activeFilterCount > 0 ? <TouchableOpacity style={styles.clearButton} onPress={clearFilters}><Text style={[styles.clearText, { textAlign, writingDirection: textDirection }]}>{t('clearFiltersCount', language, { count: activeFilterCount })}</Text></TouchableOpacity> : null}
      <FlatList data={filteredProducts} keyExtractor={(product) => product.id} contentContainerStyle={styles.list} ListEmptyComponent={<View style={styles.empty}><Ionicons name="cube-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noProductsFound', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('tryChangeFilters', language)}</Text></View>} renderItem={({ item }: { item: Product }) => (
        <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onProductSelected(item)} activeOpacity={0.8}><View style={styles.icon}><Ionicons name="cube-outline" size={24} color="#208AEF" /></View><View style={styles.info}><Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{item.name}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.dosage ?? t('dosageUnspecified', language)} • {getLocalizedCategoryName(item.specialtyId, language, specialties.find((category) => category.id === item.specialtyId || category.legacyId === item.specialtyId)?.name ?? item.specialtyId)}</Text><Text style={[styles.provider, { textAlign, writingDirection: textDirection }]}>{providerName(item)} • {item.sellerType === 'store' ? t('store', language) : t('manufacturer', language)}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('stockLabel', language)}: {item.stockQuantity} • {t(getStockStatus(item.stockQuantity, item.isAvailable), language)} • {t(item.isAvailable ? 'active' : 'inactive', language)}</Text><View style={[styles.prices, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Text style={styles.consumer}>{item.consumerPrice.toFixed(2)} {t('currencyEGP', language)}</Text><Text style={styles.pharmacist}>{item.pharmacyPriceAfterDiscount.toFixed(2)} {t('currencyEGP', language)}</Text><Text style={styles.discount}>-{item.discountPercentage}%</Text></View></View></TouchableOpacity>
      )} />
    </View>
  );
}
