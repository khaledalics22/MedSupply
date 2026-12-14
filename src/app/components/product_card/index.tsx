import { Image, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Product, Store } from '../../utils/types';
import styles from './styles';
import { useAppState } from '../../state/app_state';
import { t, type LanguageCode } from '../../i18n';

export type ProductCardProps = {
  language?: LanguageCode;
  product: Product;
  store?: Store;
  manufacturerName?: string;
  showDescription?: boolean;
  showStore?: boolean;
  showDiscount?: boolean;
  cartQuantity?: number;
  maxQuantity?: number | null;
  onPress?: () => void;
  onAddToCart?: () => void;
  onIncreaseQuantity?: () => void;
  onDecreaseQuantity?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
};

export default function ProductCard({
  language: languageProp,
  product,
  store,
  manufacturerName,
  showDescription = true,
  showStore = true,
  showDiscount = true,
  cartQuantity = 0,
  maxQuantity,
  onPress,
  onAddToCart,
  onIncreaseQuantity,
  onDecreaseQuantity,
  isFavorite = false,
  onToggleFavorite,
}: ProductCardProps) {
  const appState = useAppState();
  const language = languageProp ?? appState.language;
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const consumerPrice = product.consumerPrice;
  const pharmacyPrice = product.pharmacyPriceAfterDiscount;
  const discount = product.discountPercentage;
  const sellerName = store?.name ?? manufacturerName;
  const variantText = [product.dosage, product.packageSize, product.variant].filter(Boolean).join(' • ');
  const currency = t('currencyEGP', language);

  return (
    <View style={styles.container}>
      {onToggleFavorite ? (
        <TouchableOpacity style={styles.favoriteButton} onPress={onToggleFavorite} activeOpacity={0.8} accessibilityLabel={isFavorite ? t('removeFromFavorites', language) : t('addToFavorites', language)}>
          <Ionicons name={isFavorite ? 'heart' : 'heart-outline'} size={22} color={isFavorite ? '#FF4D67' : '#94A3B8'} />
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
        <Image source={{ uri: product.image ?? 'https://picsum.photos/seed/product/120' }} style={styles.image} />
        <Text style={[styles.name, { textAlign, writingDirection: textDirection }]} numberOfLines={1}>{product.name}</Text>
        {variantText ? <Text style={[styles.variantText, { textAlign, writingDirection: textDirection }]} numberOfLines={1}>{variantText}</Text> : null}
        {showDescription && <Text style={[styles.description, { textAlign, writingDirection: textDirection }]} numberOfLines={2}>{product.description ?? t('noDescriptionAvailable', language)}</Text>}
        {showStore && sellerName && <Text style={[styles.storeName, { textAlign, writingDirection: textDirection }]} numberOfLines={1}>{sellerName}</Text>}
      </TouchableOpacity>

      <View style={styles.priceRow}>
        <View>
          {consumerPrice > pharmacyPrice && <Text style={styles.originalPrice}>{consumerPrice} {currency}</Text>}
          <Text style={styles.price}>{pharmacyPrice} {currency}</Text>
        </View>
        {showDiscount && discount > 0 && <Text style={styles.discountBadge}>-{discount}%</Text>}
      </View>

      {!product.isAvailable || (product.stockQuantity !== null && product.stockQuantity <= 0) ? (
        <View style={styles.unavailableButton}><Text style={[styles.unavailableText, { writingDirection: textDirection }]}>{t('outOfStock', language)}</Text></View>
      ) : cartQuantity > 0 && onDecreaseQuantity && onIncreaseQuantity ? (
        <View style={styles.quantityRow}>
          <TouchableOpacity onPress={onDecreaseQuantity} style={styles.quantityButton} activeOpacity={0.8}><Text style={styles.quantityButtonText}>-</Text></TouchableOpacity>
          <Text style={styles.quantityValue}>{cartQuantity}</Text>
          <TouchableOpacity
            onPress={onIncreaseQuantity}
            disabled={maxQuantity !== null && maxQuantity !== undefined && cartQuantity >= maxQuantity}
            style={[styles.quantityButton, maxQuantity !== null && maxQuantity !== undefined && cartQuantity >= maxQuantity && styles.quantityButtonDisabled]}
            activeOpacity={0.8}>
            <Text style={styles.quantityButtonText}>+</Text>
          </TouchableOpacity>
        </View>
      ) : onAddToCart ? (
        <TouchableOpacity onPress={onAddToCart} style={styles.addButton} activeOpacity={0.8}><Text style={[styles.addButtonText, { writingDirection: textDirection }]}>{t('addToCart', language)}</Text></TouchableOpacity>
      ) : null}
    </View>
  );
}
