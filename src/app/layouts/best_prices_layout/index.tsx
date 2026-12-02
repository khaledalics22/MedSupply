import { useEffect, useMemo, useState } from "react";
import { FlatList, Text, TouchableOpacity, View } from "react-native";

import AppHeader from "../../components/app_header";
import ProductCard from "../../components/product_card";
import SearchBar from "../../components/search_bar";
import FilterPanel from "../../components/filter_panel";
import { iocContainer } from "../../models/ioc_container";
import { useAppState } from "../../state/app_state";
import { t, type LanguageCode } from "../../i18n";
import styles from "./styles";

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
  const {
    cart,
    addToCart,
    updateQuantity,
    favoriteProducts,
    toggleFavoriteProduct,
  } = useAppState();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sortMode, setSortMode] = useState<
    "priceAsc" | "priceDesc" | "discount"
  >("priceAsc");
  const [availableProducts, setAvailableProducts] = useState<
    import("../../models/data_types").Product[]
  >([]);
  const [stores, setStores] = useState<
    import("../../models/data_types").Store[]
  >([]);
  const [manufacturers, setManufacturers] = useState<
    import("../../models/data_types").Factory[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const textDirection = language === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(false);
        const [items, storeItems, manufacturerItems] = await Promise.all([
          database.getAvailableProductsAsync(),
          database.getActiveStoresAsync(),
          database.getActiveFactoriesAsync(),
        ]);
        if (!active) return;
        setAvailableProducts(items);
        setStores(storeItems);
        setManufacturers(manufacturerItems);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [database]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [query]);

  const cards = useMemo(() => {
    return availableProducts
      .filter((product) => {
        if (product.sellerType === "store")
          return stores.some(
            (store) =>
              store.id === product.sellerId && store.status === "active",
          );
        return manufacturers.some(
          (manufacturer) =>
            manufacturer.id === product.sellerId &&
            manufacturer.status === "active",
        );
      })
      .map((product) => {
        const store =
          product.sellerType === "store"
            ? stores.find((candidate) => candidate.id === product.sellerId)
            : undefined;
        const manufacturerName =
          product.sellerType === "manufacturer"
            ? manufacturers.find(
                (candidate) => candidate.id === product.sellerId,
              )?.name
            : undefined;
        return {
          key: product.id,
          product,
          sellerName:
            product.sellerType === "store"
              ? (store?.name ?? t("store", language))
              : (manufacturerName ?? t("manufacturer", language)),
          store,
        };
      });
  }, [availableProducts, manufacturers, stores, language]);

  const filtered = useMemo(() => {
    const normalized = debouncedQuery.trim().toLowerCase();
    return cards
      .filter(
        (card) =>
          !normalized ||
          card.product.name.toLowerCase().includes(normalized) ||
          card.sellerName.toLowerCase().includes(normalized),
      )
      .sort((left, right) => {
        if (sortMode === "priceDesc")
          return (
            right.product.pharmacyPriceAfterDiscount -
            left.product.pharmacyPriceAfterDiscount
          );
        if (sortMode === "discount")
          return (
            right.product.discountPercentage - left.product.discountPercentage
          );
        return (
          left.product.pharmacyPriceAfterDiscount -
          right.product.pharmacyPriceAfterDiscount
        );
      });
  }, [cards, debouncedQuery, sortMode]);

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader
          language={language}
          onBack={onBack}
          title={t("bestPrices", language)}
        />
        <View style={styles.header}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder={t("searchProducts", language)}
          />
        </View>
        <Text style={[styles.emptyState, { writingDirection: textDirection }]}>
          {t("loadingBestPrices", language)}
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <AppHeader
          language={language}
          onBack={onBack}
          title={t("bestPrices", language)}
        />
        <View style={styles.header}>
          <SearchBar
            value={query}
            onChangeText={setQuery}
            placeholder={t("searchProducts", language)}
          />
        </View>
        <Text style={[styles.emptyState, { writingDirection: textDirection }]}>
          {t("unableLoadBestPrices", language)}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader
        language={language}
        onBack={onBack}
        title={t("bestPrices", language)}
      />
      <View style={styles.header}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t("searchProducts", language)}
          showFilterButton
          onFilterPress={() => setShowFilters((visible) => !visible)}
        />
      </View>
      <FilterPanel
        visible={showFilters}
        onDismiss={() => setShowFilters(false)}
        title={t("filters", language)}
        clearLabel={t("clear", language)}
        applyLabel={t("apply", language)}
        onClear={() => setSortMode("priceAsc")}
        onApply={() => setShowFilters(false)}
      >
        <View style={styles.filterRow}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setSortMode("priceAsc")}
            style={[
              styles.filterButton,
              sortMode === "priceAsc" && styles.filterButtonActive,
            ]}
          >
            <Text
              style={[
                styles.filterButtonText,
                { writingDirection: textDirection },
                sortMode === "priceAsc" && styles.filterButtonTextActive,
              ]}
            >
              {t("lowestPrice", language)}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setSortMode("priceDesc")}
            style={[
              styles.filterButton,
              sortMode === "priceDesc" && styles.filterButtonActive,
            ]}
          >
            <Text
              style={[
                styles.filterButtonText,
                { writingDirection: textDirection },
                sortMode === "priceDesc" && styles.filterButtonTextActive,
              ]}
            >
              {t("highestPrice", language)}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setSortMode("discount")}
            style={[
              styles.filterButton,
              sortMode === "discount" && styles.filterButtonActive,
            ]}
          >
            <Text
              style={[
                styles.filterButtonText,
                { writingDirection: textDirection },
                sortMode === "discount" && styles.filterButtonTextActive,
              ]}
            >
              {t("discount", language)}
            </Text>
          </TouchableOpacity>
        </View>
      </FilterPanel>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <Text
            style={[styles.emptyState, { writingDirection: textDirection }]}
          >
            {t("noMatchingProductsFound", language)}
          </Text>
        }
        renderItem={({ item }) => {
          const cartItem = cart.find(
            (entry) => entry.productId === item.product.id,
          );
          return (
            <ProductCard
              language={language}
              product={item.product}
              store={item.store}
              manufacturerName={
                item.product.sellerType === "manufacturer"
                  ? item.sellerName
                  : undefined
              }
              cartQuantity={cartItem?.quantity ?? 0}
              maxQuantity={item.product.stockQuantity}
              isFavorite={favoriteProducts.includes(item.product.id)}
              onPress={() => onProductSelected?.(item.product.id)}
              onAddToCart={() => addToCart(item.product.id, 1)}
              onIncreaseQuantity={() =>
                updateQuantity(item.product.id, (cartItem?.quantity ?? 0) + 1)
              }
              onDecreaseQuantity={() =>
                updateQuantity(item.product.id, (cartItem?.quantity ?? 1) - 1)
              }
              onToggleFavorite={() => toggleFavoriteProduct(item.product.id)}
            />
          );
        }}
      />
    </View>
  );
}
