import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import ProductImage from '../../components/product_image';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache } from '../../state/layout_cache';
import { lt } from '../../utils/localization';
import styles from './styles';

type CatalogProduct = {
  id: string;
  name: string;
  arabicName: string;
  strength: string;
  uses: string;
  category: string;
  description: string;
  dosage: string;
  packageSize: string;
  imageUrl: string;
};

export default function AdminProductDetailLayout({ productId, onBack }: { productId: string; onBack: () => void }) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const productCache = useLazyLayoutCache<CatalogProduct | null>(
    `admin:product-detail:${productId}:language=${isArabic ? 'ar' : 'en'}`,
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      let result = await supabase
        .from('products')
        .select('id,name,arabic_name,strength,uses,category,description,dosage,package_size,image_url')
        .eq('id', productId)
        .maybeSingle();
      if (result.error) {
        result = await supabase
          .from('products')
          .select('id,name,arabic_name,strength,uses,category,description,dosage,package_size')
          .eq('id', productId)
          .maybeSingle();
      }
      if (result.error) throw result.error;
      const row = result.data as Record<string, unknown> | null;
      return row ? {
        id: String(row.id), name: String(row.name ?? ''), arabicName: String(row.arabic_name ?? ''),
        strength: String(row.strength ?? ''), uses: String(row.uses ?? ''), category: String(row.category ?? ''),
        description: String(row.description ?? ''), dosage: String(row.dosage ?? ''), packageSize: String(row.package_size ?? ''),
        imageUrl: String(row.image_url ?? ''),
      } : null;
    },
    { scope: accountScope, layoutId: 'admin:admin-product-detail' },
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(productCache.loading);
      setError(productCache.error ? lt('unableLoadProductDetails', language) : '');
      if (productCache.data !== null) setProduct(productCache.data);
    };
    load();
    return () => { active = false; };
  }, [productCache.loading, productCache.error, productCache.data, language]);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{t('productDetailsTitle', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      {loading ? <View style={styles.contentLoading}><ActivityIndicator size="small" color="#208AEF" /></View> : error ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{error}</Text></View>
      ) : !product ? (
        <View style={styles.empty}><Text style={[styles.emptyText, { textAlign }]}>{lt('catalogProductNotFound', language)}</Text></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <ProductImage uri={product.imageUrl} style={styles.image} />
          <View style={styles.card}>
            <CatalogField isArabic={isArabic} label={t('englishProductName', language)} value={product.name} />
            <CatalogField isArabic={isArabic} label={t('arabicProductName', language)} value={product.arabicName || '—'} />
            <CatalogField isArabic={isArabic} label={t('strength', language)} value={product.strength || '—'} />
            <CatalogField isArabic={isArabic} label={t('usesLabel', language)} value={product.uses || '—'} />
            <CatalogField isArabic={isArabic} label={t('categoryLabel', language)} value={product.category || '—'} />
            <CatalogField isArabic={isArabic} label={t('dosage', language)} value={product.dosage || '—'} />
            <CatalogField isArabic={isArabic} label={t('packageSize', language)} value={product.packageSize || '—'} />
            <CatalogField isArabic={isArabic} label={t('descriptionLabel', language)} value={product.description || t('noDescriptionAvailable', language)} />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function CatalogField({ isArabic, label, value }: { isArabic: boolean; label: string; value: string }) {
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  return (
    <View style={[styles.field, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
      <Text style={[styles.fieldLabel, { textAlign, writingDirection: textDirection }]}>{label}:</Text>
      <Text style={[styles.fieldValue, { textAlign, writingDirection: textDirection }]}>{value || '—'}</Text>
    </View>
  );
}
