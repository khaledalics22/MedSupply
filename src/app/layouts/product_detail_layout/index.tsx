import { Ionicons } from '@expo/vector-icons';
import { Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import AppHeader from '../../components/app_header';
import ProductCard from '../../components/product_card';
import { t, type LanguageCode } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function ProductDetailLayout({
  productId,
  language,
  onBack,
}: {
  productId: string;
  language: LanguageCode;
  onBack: () => void;
}) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct } = useAppState();
  const insets = useSafeAreaInsets();

  const [product, setProduct] = useState<import('../../models/data_types').Product | undefined>(undefined);
  const [store, setStore] = useState<import('../../models/data_types').Store | undefined>(undefined);
  const [manufacturerName, setManufacturerName] = useState<string | undefined>(undefined);
  const [specialtyName, setSpecialtyName] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(false);
        const item = await database.getProductByIdAsync(productId);
        if (!active) return;
        setProduct(item);
        if (!item) { setLoading(false); return; }

        const [provider, specialty] = await Promise.all([
          item.sellerType === 'store' ? database.getStoreByIdAsync(item.sellerId) : database.getFactoryByIdAsync(item.sellerId),
          database.getSpecialtyByIdAsync(item.specialtyId),
        ]);
        if (!active) return;
        if (item.sellerType === 'store') setStore(provider as import('../../models/data_types').Store | undefined);
        else setManufacturerName((provider as import('../../models/data_types').Factory | undefined)?.name);
        setSpecialtyName(specialty?.name ?? item.specialtyId);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [database, productId]);

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader title={t('loadingProduct', language)} language={language} onBack={onBack} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <AppHeader title={t('unableLoadProductTitle', language)} language={language} onBack={onBack} />
        <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{t('unableLoadProduct', language)}</Text>
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.container}>
        <AppHeader title={t('productNotFound', language)} language={language} onBack={onBack} />
      </View>
    );
  }

  const cartItem = cart.find((entry) => entry.sellerId === product.sellerId && entry.productId === product.id);

  return (
    <View style={styles.container}>
      <AppHeader title={product.name} language={language} onBack={onBack} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 16 + insets.bottom }]}>
        <Image source={{ uri: product.image ?? 'https://picsum.photos/seed/product/200' }} style={styles.image} />

        <Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('productDetails', language)}</Text>
        <View style={styles.card}>
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('descriptionLabel', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{product.description ?? t('noDescriptionAvailable', language)}</Text>
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('manufacturerLabel', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{product.manufacturer ?? t('naLabel', language)}</Text>
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('dosage', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{product.dosage ?? t('naLabel', language)}</Text>
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('packageSize', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{product.packageSize ?? t('standardPackage', language)}</Text>
          {product.variant ? (
            <>
              <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('variant', language)}</Text>
              <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{product.variant}</Text>
            </>
          ) : null}
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('categoryLabel', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{specialtyName ?? product.specialtyId}</Text>
          <Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{t('providerLabel', language)}</Text>
          <Text style={[styles.value, { textAlign, writingDirection: textDirection }]}>{store?.name ?? manufacturerName ?? t('naLabel', language)}</Text>
        </View>

        <Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('sellerAndPurchase', language)}</Text>
        <ProductCard
          language={language}
          product={product}
          store={store}
          manufacturerName={manufacturerName}
          cartQuantity={cartItem?.quantity ?? 0}
          maxQuantity={product.stockQuantity}
          isFavorite={favoriteProducts.includes(product.id)}
          onAddToCart={() => addToCart(product.sellerId, product.id, 1)}
          onIncreaseQuantity={() => updateQuantity(product.sellerId, product.id, (cartItem?.quantity ?? 0) + 1)}
          onDecreaseQuantity={() => updateQuantity(product.sellerId, product.id, (cartItem?.quantity ?? 1) - 1)}
          onToggleFavorite={() => toggleFavoriteProduct(product.id)}
        />
      </ScrollView>
    </View>
  );
}
