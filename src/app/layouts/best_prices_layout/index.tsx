import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from "react-native";

import AppHeader from "../../components/app_header";
import ProductCard from "../../components/product_card";
import SearchBar from "../../components/search_bar";
import FilterPanel from "../../components/filter_panel";
import { iocContainer } from "../../models/ioc_container";
import { useAppState } from "../../state/app_state";
import { t, type LanguageCode } from "../../i18n";
import styles from "./styles";

type BestPriceCard = {
  key: string;
  product: import("../../models/data_types").Product;
  sellerName: string;
  store?: import("../../models/data_types").Store;
};

export default function BestPricesLayout({
  language,
  onBack,
  onProductSelected,
}: {
  language: LanguageCode;
  onBack: () => void;
  onProductSelected?: (productId: string) => void;
}) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct, offerInvalidationVersion } = useAppState();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [cards, setCards] = useState<BestPriceCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const PAGE_SIZE = 25;
  const textDirection = language === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (offset > 0 && inFlightRef.current) return;
      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      try {
        const page = await database.getBestPriceOffersAsync(offset, debouncedQuery, PAGE_SIZE);
        if (!active || requestId !== requestIdRef.current) return;
        const nextCards = page.products.map((product) => ({
          key: `${product.sellerId}:${product.id}`,
          product,
          sellerName:
            product.manufacturer ??
            (product.sellerType === "store"
              ? t("store", language)
              : t("manufacturer", language)),
          store: undefined,
        }));
        setCards((current) => offset === 0
          ? nextCards
          : [...current, ...nextCards.filter((card) => !current.some((existing) => existing.key === card.key))]);
        setOffset((current) => offset === 0 ? 0 : current);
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
  }, [database, debouncedQuery, offset, refreshVersion, language, offerInvalidationVersion]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(true);
    setRefreshVersion((value) => value + 1);
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader language={language} onBack={onBack} title={t("bestPrices", language)} />
        <View style={styles.header}><SearchBar value={query} onChangeText={setQuery} placeholder={t("searchProducts", language)} /></View>
        <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t("loadingBestPrices", language)}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <AppHeader language={language} onBack={onBack} title={t("bestPrices", language)} />
        <View style={styles.header}><SearchBar value={query} onChangeText={setQuery} placeholder={t("searchProducts", language)} /></View>
        <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t("unableLoadBestPrices", language)}</Text>
        <TouchableOpacity style={styles.filterButton} onPress={refresh}><Text style={styles.filterButtonText}>{t("retry", language)}</Text></TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t("bestPrices", language)} />
      <View style={styles.header}>
        <SearchBar value={query} onChangeText={setQuery} placeholder={t("searchProducts", language)} showFilterButton onFilterPress={() => setShowFilters((visible) => !visible)} />
      </View>
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t("filters", language)} clearLabel={t("clear", language)} applyLabel={t("apply", language)} onClear={() => setShowFilters(false)} onApply={() => setShowFilters(false)}>
        <View style={styles.filterRow}>
          <View style={[styles.filterButton, styles.filterButtonActive]}><Text style={[styles.filterButtonText, styles.filterButtonTextActive, { writingDirection: textDirection }]}>{t("highestDiscount", language)}</Text></View>
        </View>
      </FilterPanel>
      <FlatList
        data={cards}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        refreshing={loading && cards.length > 0}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
        ListEmptyComponent={<Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t("noMatchingProductsFound", language)}</Text>}
        renderItem={({ item }) => {
          const cartItem = cart.find((entry) => entry.sellerId === item.product.sellerId && entry.productId === item.product.id);
          return (
            <ProductCard
              language={language}
              product={item.product}
              store={item.store}
              manufacturerName={item.sellerName}
              cartQuantity={cartItem?.quantity ?? 0}
              maxQuantity={item.product.stockQuantity}
              isFavorite={favoriteProducts.includes(item.product.id)}
              onPress={() => onProductSelected?.(item.product.id)}
              onAddToCart={() => addToCart(item.product.sellerId, item.product.id, 1)}
              onIncreaseQuantity={() => updateQuantity(item.product.sellerId, item.product.id, (cartItem?.quantity ?? 0) + 1)}
              onDecreaseQuantity={() => updateQuantity(item.product.sellerId, item.product.id, (cartItem?.quantity ?? 1) - 1)}
              onToggleFavorite={() => toggleFavoriteProduct(item.product.id)}
            />
          );
        }}
      />
    </View>
  );
}
