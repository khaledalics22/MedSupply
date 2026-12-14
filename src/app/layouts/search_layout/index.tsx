import { useMemo, useState } from 'react';
/*
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import ProductCard from '../../components/product_card';
import SearchBar from '../../components/search_bar';
import { t, type LanguageCode } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import { getLocalizedCategoryName } from '../../utils/category_localization';
import styles from './styles';

const database = iocContainer.getDatabase();

type SearchProps = {
  language: LanguageCode;
  categoryType?: any;
  notificationsCount?: number;
  onProductSelected?: (productId: string) => void;
  onItemSelected?: (item: any) => void;
  onNotificationsPress?: () => void;
};

export default function Search({ language, onProductSelected }: SearchProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [providerType, setProviderType] = useState<'all' | 'store' | 'manufacturer'>('all');
  const [categoryId, setCategoryId] = useState<'all' | string>('all');
  const [minDiscount, setMinDiscount] = useState('');
  const [includeOutOfStock, setIncludeOutOfStock] = useState(false);
  const [sortMode, setSortMode] = useState<'none' | 'priceAsc' | 'priceDesc' | 'discount'>('none');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const [availableProducts, setAvailableProducts] = useState<import('../../models/data_types').Product[]>([]);
  const [specialties, setSpecialties] = useState<import('../../models/data_types').Specialty[]>([]);
  const [stores, setStores] = useState<import('../../models/data_types').Store[]>([]);
  const [manufacturers, setManufacturers] = useState<import('../../models/data_types').Factory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(false);
        const [specialtyItems, storeItems, manufacturerItems, availableItems] = await Promise.all([
          database.getSpecialtiesAsync(),
          database.getActiveStoresAsync(),
          database.getActiveFactoriesAsync(),
          database.getAvailableProductsAsync(),
        ]);
        if (!active) return;
        setSpecialties(specialtyItems);
        setStores(storeItems);
        setManufacturers(manufacturerItems);
        setAvailableProducts(availableItems);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [database]);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query.trim().replace(/\s+/g, ' ')), 250);
    return () => clearTimeout(timeout);
  }, [query]);

  const items = useMemo(() => {
    let products = availableProducts.filter((product) => {
      if (providerType !== 'all' && product.sellerType !== providerType) return false;
      if (!includeOutOfStock && (!product.isAvailable || (product.stockQuantity !== null && product.stockQuantity <= 0))) return false;

      if (product.sellerType === 'store') {
        if (!stores.some((store) => store.id === product.sellerId && store.status === 'active')) return false;
      } else {
        if (!manufacturers.some((manufacturer) => manufacturer.id === product.sellerId && manufacturer.status === 'active')) return false;
      }

      if (categoryId !== 'all') {
        const selectedSpecialty = specialties.find((specialty) => specialty.id === categoryId || specialty.legacyId === categoryId);
        if (!(product.specialtyId === categoryId || (selectedSpecialty && (product.specialtyId === selectedSpecialty.id || product.specialtyId === selectedSpecialty.legacyId)))) return false;
      }
      if (minDiscount.trim()) {
        const minimum = Number(minDiscount);
        if (!Number.isFinite(minimum) || product.discountPercentage < minimum) return false;
      }

      if (debouncedQuery) {
        const name = product.name.toLowerCase().replace(/\s+/g, ' ').trim();
        const dosage = (product.dosage ?? '').toLowerCase().replace(/\s+/g, '').trim();
        const compactQuery = debouncedQuery.replace(/\s+/g, '');
        if (!name.includes(debouncedQuery) && !dosage.includes(compactQuery)) return false;
      }
      return true;
    });

    if (sortMode === 'priceAsc') products = [...products].sort((a, b) => a.pharmacyPriceAfterDiscount - b.pharmacyPriceAfterDiscount);
    if (sortMode === 'priceDesc') products = [...products].sort((a, b) => b.pharmacyPriceAfterDiscount - a.pharmacyPriceAfterDiscount);
    if (sortMode === 'discount') products = [...products].sort((a, b) => b.discountPercentage - a.discountPercentage);

    return products;
  }, [debouncedQuery, providerType, categoryId, minDiscount, includeOutOfStock, sortMode, availableProducts, stores, manufacturers, specialties]);

  const clearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setProviderType('all');
    setCategoryId('all');
    setMinDiscount('');
    setIncludeOutOfStock(false);
    setSortMode('none');
  };

  const activeFilterCount = (providerType !== 'all' ? 1 : 0) + (categoryId !== 'all' ? 1 : 0) + (minDiscount.trim() ? 1 : 0) + (includeOutOfStock ? 1 : 0) + (sortMode !== 'none' ? 1 : 0);

  return (
    <View style={[styles.container, { direction: language === 'ar' ? 'rtl' : 'ltr' }]}>
      <View style={styles.header}>
        <SearchBar value={query} onChangeText={setQuery} placeholder={t('searchProducts', language)} placeholderTextColor="rgba(255,255,255,0.8)" showFilterButton onFilterPress={() => setShowFilterMenu((value) => !value)} />
        {query.length > 0 ? <TouchableOpacity onPress={() => { setQuery(''); setDebouncedQuery(''); }} style={styles.clearSearch}><Text style={[styles.clearSearchText, { writingDirection: textDirection }]}>{t('clear', language)}</Text></TouchableOpacity> : null}
      </View>

      {showFilterMenu ? (
        <View style={styles.dropDownMenu}>
          <Text style={[styles.menuHeader, { textAlign, writingDirection: textDirection }]}>{t('sortAndAvailability', language)}</Text>
          {([
            ['none', t('noSort', language)],
            ['priceAsc', t('lowestPharmacistPrice', language)],
            ['priceDesc', t('highestPharmacistPrice', language)],
            ['discount', t('highestDiscount', language)],
          ] as const).map(([value, label]) => (
            <TouchableOpacity key={value} style={[styles.menuOption, sortMode === value && styles.menuOptionSelected]} onPress={() => setSortMode(value)}>
              <Text style={[styles.menuOptionText, { textAlign, writingDirection: textDirection }, sortMode === value && styles.menuOptionTextSelected]}>{label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={[styles.menuOption, includeOutOfStock && styles.menuOptionSelected]} onPress={() => setIncludeOutOfStock((current) => !current)}>
            <Text style={[styles.menuOptionText, { textAlign, writingDirection: textDirection }, includeOutOfStock && styles.menuOptionTextSelected]}>{t(includeOutOfStock ? 'includingOutOfStock' : 'includeOutOfStock', language)}</Text>
          </TouchableOpacity>

          <View style={[styles.filterRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            {(['all', 'store', 'manufacturer'] as const).map((type) => (
              <TouchableOpacity key={type} style={[styles.filterButton, providerType === type && styles.filterButtonActive]} onPress={() => setProviderType(type)}>
                <Text style={[styles.filterButtonText, { textAlign, writingDirection: textDirection }, providerType === type && styles.filterButtonTextActive]}>{type === 'all' ? t('allProviders', language) : type === 'store' ? t('stores', language) : t('manufacturers', language)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.categoryRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            {(['all', ...specialties.map((item) => item.id)] as const).map((id) => {
              const specialty = specialties.find((item) => item.id === id);
              return (
                <TouchableOpacity key={id} style={[styles.categoryButton, categoryId === id && styles.categoryButtonActive]} onPress={() => setCategoryId(id)}>
                  <Text style={[styles.categoryText, { textAlign, writingDirection: textDirection }, categoryId === id && styles.categoryTextActive]}>{id === 'all' ? t('allCategories', language) : getLocalizedCategoryName(specialty?.legacyId ?? specialty?.id ?? id, language, specialty?.name ?? id)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.discountRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
            <Text style={[styles.discountLabel, { writingDirection: textDirection }]}>{t('minimumDiscount', language)}</Text>
            <TextInput value={minDiscount} onChangeText={setMinDiscount} keyboardType="numeric" placeholder="0" style={styles.discountInput} />
          </View>

          {activeFilterCount > 0 ? <TouchableOpacity style={styles.clearFilters} onPress={clearFilters}><Text style={[styles.clearFiltersText, { writingDirection: textDirection }]}>{t('clearFiltersCount', language, { count: activeFilterCount })}</Text></TouchableOpacity> : null}
        </View>
      ) : null}

      {loading ? <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('loadingProducts', language)}</Text> : error ? <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('unableLoadSearchProducts', language)}</Text> : null}

      <FlatList
        key={language}
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={<Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('noMatchingItems', language)}</Text>}
        renderItem={({ item }) => {
          const cartItem = cart.find((entry) => entry.sellerId === item.sellerId && entry.productId === item.id);
          const store = item.sellerType === 'store' ? stores.find((candidate) => candidate.id === item.sellerId) : undefined;
          const manufacturerName = item.sellerType === 'manufacturer' ? manufacturers.find((candidate) => candidate.id === item.sellerId)?.name : undefined;
          return (
            <View>
              <ProductCard
                language={language}
                product={item}
                store={store}
                manufacturerName={manufacturerName}
                cartQuantity={cartItem?.quantity ?? 0}
                maxQuantity={item.stockQuantity}
                isFavorite={favoriteProducts.includes(item.id)}
                onPress={() => onProductSelected?.(item.id)}
                onAddToCart={() => addToCart(item.sellerId, item.id, 1)}
                onIncreaseQuantity={() => updateQuantity(item.sellerId, item.id, (cartItem?.quantity ?? 0) + 1)}
                onDecreaseQuantity={() => updateQuantity(item.sellerId, item.id, (cartItem?.quantity ?? 1) - 1)}
                onToggleFavorite={() => toggleFavoriteProduct(item.id)}
              />
            </View>
          );
        }}
      />
    </View>
  );
}
*/
export { default } from './unified_search';
export type { SearchMode } from './unified_search';
