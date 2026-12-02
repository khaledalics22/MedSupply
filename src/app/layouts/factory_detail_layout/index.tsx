import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import AppHeader from '../../components/app_header';
import ProductCard from '../../components/product_card';
import SearchBar from '../../components/search_bar';
import { t, type LanguageCode } from '../../i18n';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import { matchesAnySearch } from '../../utils/search';
import styles from './styles';

export default function FactoryDetailLayout({
  factoryId,
  language,
  onBack,
  onProductSelected,
}: {
  factoryId: string;
  language: LanguageCode;
  onBack: () => void;
  onProductSelected?: (productId: string) => void;
}) {
  const database = iocContainer.getDatabase();
  const { cart, addToCart, updateQuantity, favoriteProducts, toggleFavoriteProduct } = useAppState();
  const [productQuery, setProductQuery] = useState('');
  const [factory, setFactory] = useState<import('../../models/data_types').Factory | undefined>(undefined);
  const [providerProducts, setProviderProducts] = useState<import('../../models/data_types').Product[]>([]);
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
        const [item, items] = await Promise.all([
          database.getFactoryByIdAsync(factoryId),
          database.getProductsByManufacturerAsync(factoryId),
        ]);
        if (!active) return;
        setFactory(item);
        setProviderProducts(items);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [database, factoryId]);

  const products = useMemo(() => {
    return providerProducts.filter((product) => matchesAnySearch([product.name, product.description, product.dosage, product.packageSize], productQuery));
  }, [providerProducts, productQuery]);

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader title={t('manufacturerDetails', language)} language={language} onBack={onBack} />
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('loadingFactoryDetail', language)}</Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <AppHeader title={t('manufacturerDetails', language)} language={language} onBack={onBack} />
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('unableLoadFactoryDetail', language)}</Text>
        </View>
      </View>
    );
  }

  if (!factory || factory.status !== 'active') {
    return (
      <View style={styles.container}>
        <AppHeader title={t('manufacturerDetails', language)} language={language} onBack={onBack} />
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.8}><Ionicons name="arrow-back" size={20} color="#fff" /></TouchableOpacity>
          <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('factoryNotFound', language)}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader title={t('manufacturerDetails', language)} language={language} onBack={onBack} />
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.8}><Ionicons name="arrow-back" size={20} color="#fff" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{factory.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Image source={{ uri: factory.image ?? 'https://picsum.photos/seed/factory/240' }} style={styles.image} />

        <View style={styles.infoCard}>
          <Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{factory.name}</Text>
          <Text style={[styles.description, { textAlign, writingDirection: textDirection }]}>{factory.description === 'No description available' ? t('noDescriptionAvailable', language) : (factory.description ?? t('noDescriptionAvailable', language))}</Text>
          <Text style={[styles.detail, { textAlign, writingDirection: textDirection }]}>{t('detailLocationLabel', language)}: {typeof factory.location === 'string' ? factory.location : t('locationUnavailable', language)}</Text>
          <Text style={[styles.detail, { textAlign, writingDirection: textDirection }]}>{t('detailCertificationLabel', language)}: {factory.certification === 'Pending' ? t('pending', language) : factory.certification}</Text>
          <Text style={[styles.detail, { textAlign, writingDirection: textDirection }]}>{t('detailCapacityLabel', language)}: {factory.productionCapacity === 'Not specified' ? t('notSpecified', language) : factory.productionCapacity}</Text>
        </View>

        <Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('factoryProducts', language)}</Text>
        <SearchBar value={productQuery} onChangeText={setProductQuery} placeholder={t('searchManufacturerProducts', language)} />
        <View style={styles.listWrap}>
          {products.map((product) => {
            const cartItem = cart.find((entry) => entry.productId === product.id);
            const isFavorite = favoriteProducts.includes(product.id);
            return (
              <ProductCard
                key={product.id}
                language={language}
                product={product}
                manufacturerName={factory.name}
                cartQuantity={cartItem?.quantity ?? 0}
                maxQuantity={product.stockQuantity}
                isFavorite={isFavorite}
                onPress={() => onProductSelected?.(product.id)}
                onAddToCart={() => addToCart(product.id, 1)}
                onIncreaseQuantity={() => updateQuantity(product.id, (cartItem?.quantity ?? 0) + 1)}
                onDecreaseQuantity={() => updateQuantity(product.id, (cartItem?.quantity ?? 1) - 1)}
                onToggleFavorite={() => toggleFavoriteProduct(product.id)}
              />
            );
          })}
          {products.length === 0 && <Text style={[styles.emptyState, { writingDirection: textDirection }]}>{t('noMatchingManufacturerProducts', language)}</Text>}
        </View>
      </ScrollView>
    </View>
  );
}
