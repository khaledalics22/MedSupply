import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import ProductCard from '../../components/product_card';
import { t, type LanguageCode } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function FavoritesLayout({ language, onBack, onProductSelected }: { language: LanguageCode; onBack: () => void; onProductSelected: (productId: string) => void }) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct } = useAppState();
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<'none' | 'priceAsc' | 'priceDesc' | 'discount'>('none');
  const [favoriteItems, setFavoriteItems] = useState<import('../../models/data_types').Product[]>([]);
  const [storeLookup, setStoreLookup] = useState<Record<string, import('../../models/data_types').Store>>({});
  const [manufacturerLookup, setManufacturerLookup] = useState<Record<string, import('../../models/data_types').Factory>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError(false);
      try {
        const results = await Promise.all(favoriteProducts.map((productId) => database.getProductByIdAsync(productId)));
        const products = results.filter((product): product is NonNullable<typeof product> => Boolean(product));
        if (!active) return;
        const storeIds = Array.from(new Set(products.filter((product) => product.sellerType === 'store').map((product) => product.sellerId)));
        const manufacturerIds = Array.from(new Set(products.filter((product) => product.sellerType === 'manufacturer').map((product) => product.sellerId)));
        const [stores, manufacturers] = await Promise.all([
          Promise.all(storeIds.map((storeId) => database.getStoreByIdAsync(storeId))),
          Promise.all(manufacturerIds.map((manufacturerId) => database.getFactoryByIdAsync(manufacturerId))),
        ]);
        if (!active) return;
        setFavoriteItems(products);
        setStoreLookup(Object.fromEntries(stores.filter((store): store is import('../../models/data_types').Store => Boolean(store)).map((store) => [store.id, store])));
        setManufacturerLookup(Object.fromEntries(manufacturers.filter((manufacturer): manufacturer is import('../../models/data_types').Factory => Boolean(manufacturer)).map((manufacturer) => [manufacturer.id, manufacturer])));
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [database, favoriteProducts]);

  const favoriteItemsSorted = useMemo(() => {
    let products = [...favoriteItems];
    if (sortMode === 'priceAsc') products.sort((left, right) => left.pharmacyPriceAfterDiscount - right.pharmacyPriceAfterDiscount);
    if (sortMode === 'priceDesc') products.sort((left, right) => right.pharmacyPriceAfterDiscount - left.pharmacyPriceAfterDiscount);
    if (sortMode === 'discount') products.sort((left, right) => right.discountPercentage - left.discountPercentage);
    return products;
  }, [favoriteItems, sortMode]);

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return favoriteItemsSorted.filter((product) => {
      const name = product.name.toLowerCase();
      const dosage = (product.dosage ?? '').toLowerCase();
      return name.includes(normalized) || dosage.includes(normalized);
    });
  }, [query, favoriteItemsSorted]);

  if (loading) {
    return <View style={[styles.container, { direction: textDirection, justifyContent: 'center', alignItems: 'center' }]}><Text style={[{ textAlign, writingDirection: textDirection }, { color: '#102A43' }]}>{t('favoritesLoading', language)}</Text></View>;
  }

  if (error) {
    return <View style={[styles.container, { direction: textDirection, justifyContent: 'center', alignItems: 'center', padding: 16 }]}><Text style={[{ textAlign, writingDirection: textDirection }, { color: '#102A43' }]}>{t('unableLoadFavorites', language)}</Text></View>;
  }

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{t('favoritesTitle', language)}</Text>
        <View style={styles.headerSpace} />
      </View>

      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('searchFavorites', language)} style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => setSortMode('none')} onApply={() => setShowFilters(false)}>
        <View style={[styles.sortRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          {(['none', 'priceAsc', 'priceDesc', 'discount'] as const).map((sort) => (
            <TouchableOpacity key={sort} style={[styles.sortButton, sortMode === sort && styles.sortButtonActive]} onPress={() => setSortMode(sort)}>
              <Text style={[styles.sortText, { writingDirection: textDirection }, sortMode === sort && styles.sortTextActive]}>
                {sort === 'none' ? t('defaultSort', language) : sort === 'priceAsc' ? t('lowestPrice', language) : sort === 'priceDesc' ? t('highestPrice', language) : t('highestDiscount', language)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </FilterPanel>

      <FlatList
        data={filteredItems}
        keyExtractor={(product) => product.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<View style={styles.empty}><Ionicons name="heart-outline" size={42} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noFavoritesFound', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('favoritesEmptyHint', language)}</Text></View>}
        renderItem={({ item }) => {
          const cartItem = cart.find((entry) => entry.sellerId === item.sellerId && entry.productId === item.id);
          const store = item.sellerType === 'store' ? storeLookup[item.sellerId] : undefined;
          const manufacturerName = item.sellerType === 'manufacturer' ? manufacturerLookup[item.sellerId]?.name : undefined;
          const providerActive = item.sellerType === 'store' ? storeLookup[item.sellerId]?.status === 'active' : manufacturerLookup[item.sellerId]?.status === 'active';
          const unavailable = !item.isAvailable || (item.stockQuantity !== null && item.stockQuantity <= 0) || !providerActive;
          return (
            <View>
              {unavailable ? <View style={styles.unavailableNotice}><Text style={[styles.unavailableText, { textAlign, writingDirection: textDirection }]}>{t('favoritesUnavailableProvider', language)}</Text></View> : null}
              <ProductCard
                language={language}
                product={item}
                store={store}
                manufacturerName={manufacturerName}
                cartQuantity={cartItem?.quantity ?? 0}
                maxQuantity={item.stockQuantity}
                onPress={() => onProductSelected(item.id)}
                onAddToCart={unavailable ? undefined : () => addToCart(item.sellerId, item.id, 1)}
                onIncreaseQuantity={() => updateQuantity(item.sellerId, item.id, (cartItem?.quantity ?? 0) + 1)}
                onDecreaseQuantity={() => updateQuantity(item.sellerId, item.id, (cartItem?.quantity ?? 1) - 1)}
                isFavorite
                onToggleFavorite={() => toggleFavoriteProduct(item.id)}
              />
            </View>
          );
        }}
      />
    </View>
  );
}
