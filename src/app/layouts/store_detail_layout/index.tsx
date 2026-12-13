import { Ionicons } from "@expo/vector-icons";
import { Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useEffect, useMemo, useState } from "react";

import AppHeader from "../../components/app_header";
import ProductCard from "../../components/product_card";
import SearchBar from "../../components/search_bar";
import { matchesAnySearch } from "../../utils/search";
import { t, type LanguageCode } from "../../i18n";
import { iocContainer } from "../../models/ioc_container";
import { useAppState } from "../../state/app_state";
import styles from "./styles";

export default function StoreDetailLayout({
  storeId,
  language,
  onBack,
  onProductSelected,
}: {
  storeId: string;
  language: LanguageCode;
  onBack: () => void;
  onProductSelected?: (productId: string) => void;
}) {
  const database = iocContainer.getDatabase();
  const {
    cart,
    addToCart,
    updateQuantity,
    favoriteStores,
    toggleFavoriteStore,
    orders,
    favoriteProducts,
    toggleFavoriteProduct,
  } = useAppState();
  const [tab, setTab] = useState<"medicines" | "pending" | "my-orders">(
    "medicines",
  );
  const [productQuery, setProductQuery] = useState("");
  const [store, setStore] = useState<
    import("../../models/data_types").Store | undefined
  >(undefined);
  const [products, setProducts] = useState<
    import("../../models/data_types").Product[]
  >([]);
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  const currency = t("currencyEGP", language);

  useEffect(() => {
    let active = true;
    database.getStoreByIdAsync(storeId).then((item) => {
      if (active) setStore(item);
    });
    database.getProductsByStoreAsync(storeId).then((items) => {
      if (active) setProducts(items);
    });
    return () => {
      active = false;
    };
  }, [database, storeId]);

  const pendingOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.sellerType === "store" &&
          order.sellerId === storeId &&
          order.status === "pending",
      ),
    [orders, storeId],
  );
  const deliveredOrders = useMemo(
    () =>
      orders.filter(
        (order) =>
          order.sellerType === "store" &&
          order.sellerId === storeId &&
          order.status === "completed",
      ),
    [orders, storeId],
  );

  if (!store || store.status !== "active") {
    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <AppHeader
          title={
            store
              ? t("storeInactiveText", language)
              : t("storeNotFound", language)
          }
          language={language}
          onBack={onBack}
        />
      </View>
    );
  }

  const isFavorite = favoriteStores.includes(storeId);

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <AppHeader title={store.name} language={language} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.imageWrap}>
          <Image
            source={{
              uri: store.image ?? "https://picsum.photos/seed/store/240",
            }}
            style={styles.image}
          />
          <TouchableOpacity
            style={styles.favoriteButton}
            activeOpacity={0.8}
            onPress={() => toggleFavoriteStore(storeId)}
          >
            <Ionicons
              name={isFavorite ? "heart" : "heart-outline"}
              size={18}
              color={isFavorite ? "#FF4D67" : "#fff"}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.infoCard}>
          <Text
            style={[
              styles.storeName,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {store.name}
          </Text>
          <Text
            style={[
              styles.storeDescription,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {store.description === "No description available"
              ? t("noDescriptionAvailable", language)
              : (store.description ?? t("noDescriptionAvailable", language))}
          </Text>
          <Text
            style={[
              styles.detailText,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {store.address ?? t("addressUnavailable", language)}
          </Text>
          <Text
            style={[
              styles.detailText,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("ratingLabel", language)}: {store.rating ?? 0}/5
          </Text>
        </View>
        <View
          style={[
            styles.tabs,
            { flexDirection: isArabic ? "row-reverse" : "row" },
          ]}
        >
          {[
            { key: "medicines", label: t("medicines", language) },
            { key: "pending", label: t("pendingOrdersLabel", language) },
            { key: "my-orders", label: t("myOrders", language) },
          ].map((item) => (
            <TouchableOpacity
              key={item.key}
              activeOpacity={0.8}
              onPress={() =>
                setTab(item.key as "medicines" | "pending" | "my-orders")
              }
              style={[styles.tab, tab === item.key && styles.tabActive]}
            >
              <Text
                style={[
                  styles.tabText,
                  tab === item.key && styles.tabTextActive,
                  { writingDirection: textDirection },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === "medicines" && (
          <View style={styles.listWrap}>
            <SearchBar
              value={productQuery}
              onChangeText={setProductQuery}
              placeholder={t("searchStoreProducts", language)}
            />
            {products.length === 0 ? (
              <Text
                style={[
                  styles.emptyState,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("noStoreProducts", language)}
              </Text>
            ) : (
              products
                .filter((product) =>
                  matchesAnySearch(
                    [
                      product.name,
                      product.description,
                      product.dosage,
                      product.packageSize,
                    ],
                    productQuery,
                  ),
                )
                .map((product) => {
                  const cartItem = cart.find(
                    (entry) => entry.sellerId === store.id && entry.productId === product.id,
                  );
                  return (
                    <ProductCard
                      key={product.id}
                      language={language}
                      product={product}
                      store={store}
                      cartQuantity={cartItem?.quantity ?? 0}
                      maxQuantity={product.stockQuantity}
                      isFavorite={favoriteProducts.includes(product.id)}
                      onToggleFavorite={() => toggleFavoriteProduct(product.id)}
                      onPress={() => onProductSelected?.(product.id)}
                      onAddToCart={() => addToCart(store.id, product.id, 1)}
                      onIncreaseQuantity={() =>
                        updateQuantity(
                          store.id,
                          product.id,
                          (cartItem?.quantity ?? 0) + 1,
                        )
                      }
                      onDecreaseQuantity={() =>
                        updateQuantity(
                          store.id,
                          product.id,
                          (cartItem?.quantity ?? 1) - 1,
                        )
                      }
                    />
                  );
                })
            )}
          </View>
        )}

        {tab === "pending" && (
          <View style={styles.listWrap}>
            {pendingOrders.length === 0 ? (
              <Text
                style={[
                  styles.emptyState,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("noStorePendingOrders", language)}
              </Text>
            ) : (
              pendingOrders.map((order) => (
                <View key={order.id} style={styles.orderCard}>
                  <Text
                    style={[
                      styles.orderId,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.id}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.createdAt}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.totalItems} {t("items", language)}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.totalPrice} {currency}
                  </Text>
                  <Text
                    style={[
                      styles.orderStatus,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("pending", language)}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {tab === "my-orders" && (
          <View style={styles.listWrap}>
            {deliveredOrders.length === 0 ? (
              <Text
                style={[
                  styles.emptyState,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("noStorePreviousOrders", language)}
              </Text>
            ) : (
              deliveredOrders.map((order) => (
                <View key={order.id} style={styles.orderCard}>
                  <Text
                    style={[
                      styles.orderId,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.id}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.createdAt}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.totalItems} {t("items", language)}
                  </Text>
                  <Text
                    style={[
                      styles.orderMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {order.totalPrice} {currency}
                  </Text>
                  <Text
                    style={[
                      styles.orderStatus,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("completed", language)}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
