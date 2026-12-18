import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useMemo, useState } from 'react';

import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import ProductImage from '../../components/product_image';
import styles from './styles';

type Offer = {
  productId: string;
  productName: string;
  consumerPrice: number;
  pharmacistPrice: number;
  discountPercentage: number;
  stockQuantity: number | null;
  isAvailable: boolean;
  imageUrl?: string;
};

export default function ProviderDetailsLayout({ providerId, onBack, onEdit, onAddOffer, onImportOffers, onOfferSelected }: { providerId: string; onBack: () => void; onEdit: (providerId: string) => void; onAddOffer: (providerId: string) => void; onImportOffers: (providerId: string) => void; onOfferSelected: (providerId: string, productId: string) => void }) {
  const { language } = useAppState();
  const [provider, setProvider] = useState<Record<string, unknown> | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        const [providerResult, offerResult] = await Promise.all([
          supabase.from('providers').select('*').eq('id', providerId).is('deleted_at', null).single(),
          supabase.from('product_offers').select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available,products(id,name,arabic_name,dosage,image_url)').eq('provider_id', providerId),
        ]);
        if (providerResult.error) throw providerResult.error;
        if (offerResult.error) throw offerResult.error;
        if (!active) return;
        setProvider(providerResult.data ?? null);
        setOffers((offerResult.data ?? []).map((row) => {
          const productData = row.products as unknown;
          const product = Array.isArray(productData) ? productData[0] as Record<string, unknown> | undefined : productData as Record<string, unknown> | undefined;
          return {
            productId: String(row.product_id),
            productName: product?.name ? (isArabic && product.arabic_name ? String(product.arabic_name) : String(product.name)) : String(row.product_id),
            consumerPrice: Number(row.consumer_price ?? 0), pharmacistPrice: Number(row.pharmacist_price ?? 0),
            discountPercentage: Number(row.discount_percentage ?? 0), stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity), isAvailable: Boolean(row.is_available),
            imageUrl: product?.image_url == null ? undefined : String(product.image_url),
          };
        }));
      } catch {
        if (active) setError(isArabic ? 'تعذر تحميل بيانات المورّد.' : 'Unable to load provider details.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [providerId, refreshVersion, isArabic]);

  const associatedProducts = useMemo(() => {
    const unique = new Map<string, Offer>();
    for (const offer of offers) if (!unique.has(offer.productId)) unique.set(offer.productId, offer);
    return Array.from(unique.values());
  }, [offers]);

  const changeStatus = async () => {
    if (!provider || statusBusy) return;
    setStatusBusy(true); setError('');
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const currentStatus = String(provider.status);
      const rpcName = currentStatus === 'active' ? 'deactivate_provider' : 'activate_provider';
      const { data, error: rpcError } = await supabase.rpc(rpcName, { p_provider_id: providerId });
      if (rpcError) throw rpcError;
      if (data) setProvider(data as unknown as Record<string, unknown>);
      setConfirmStatus(false);
      setRefreshVersion((value) => value + 1);
    } catch {
      setError(isArabic ? 'تعذر تحديث حالة المورّد.' : 'Unable to update provider status.');
      setConfirmStatus(false);
    } finally {
      setStatusBusy(false);
    }
  };

  if (loading) return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'تفاصيل المورّد' : 'Provider Details'}</Text>
        <View style={{ width: 40 }} />
      </View>
      <View style={{ alignItems: 'center', paddingTop: 24 }}><ActivityIndicator size="small" color="#208AEF" /></View>
    </View>
  );
  if (!provider) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign }]}>{isArabic ? 'المورّد غير موجود' : 'Provider not found'}</Text></View></View>;

  const providerType = String(provider.provider_type);
  const status = String(provider.status);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{isArabic ? 'تفاصيل المورّد' : 'Provider Details'}</Text>
        <TouchableOpacity style={styles.editButton} onPress={() => onEdit(providerId)}><Ionicons name="create-outline" size={20} color="#FFFFFF" /></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Text style={[styles.error, { textAlign }]}>{error}</Text> : null}
        <View style={styles.infoCard}>
          <View style={styles.icon}><Ionicons name={providerType === 'store' ? 'storefront-outline' : 'business-outline'} size={30} color="#208AEF" /></View>
          <Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{String(provider.name ?? '')}</Text>
          <View style={[styles.status, status === 'active' ? styles.statusActive : styles.statusInactive]}><Text style={[styles.statusText, status === 'active' ? styles.statusTextActive : styles.statusTextInactive]}>{t(status as 'active' | 'inactive', language)}</Text></View>
          <InfoRow isArabic={isArabic} icon="git-network-outline" label={isArabic ? 'نوع المورّد' : 'Provider Type'} value={providerType === 'store' ? t('store', language) : t('manufacturer', language)} />
          <InfoRow isArabic={isArabic} icon="person-outline" label={t('contactPerson', language)} value={provider.contact_person == null ? (isArabic ? 'غير متوفر' : 'Unavailable') : String(provider.contact_person)} />
          <InfoRow isArabic={isArabic} icon="call-outline" label={t('phone', language)} value={String(provider.phone ?? '')} />
          <InfoRow isArabic={isArabic} icon="mail-outline" label={isArabic ? 'البريد الإلكتروني' : 'Email'} value={provider.email == null ? (isArabic ? 'غير متوفر' : 'Unavailable') : String(provider.email)} />
          <InfoRow isArabic={isArabic} icon="information-circle-outline" label={isArabic ? 'الوصف' : 'Description'} value={provider.description == null ? (isArabic ? 'غير متوفر' : 'Unavailable') : String(provider.description)} />
          {providerType === 'manufacturer' && provider.certification ? <InfoRow isArabic={isArabic} icon="ribbon-outline" label={isArabic ? 'الشهادة' : 'Certification'} value={String(provider.certification)} /> : null}
          {providerType === 'store' && provider.rating != null ? <InfoRow isArabic={isArabic} icon="star-outline" label={isArabic ? 'التقييم' : 'Rating'} value={String(provider.rating)} /> : null}
          <InfoRow isArabic={isArabic} icon="cash-outline" label={isArabic ? 'الحد الأدنى للطلب' : 'Minimum Order'} value={`${Number(provider.minimum_order_value ?? 0).toFixed(2)} ${t('currencyEGP', language)}`} />
        </View>
        <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={styles.editAction} onPress={() => onEdit(providerId)}><Ionicons name="create-outline" size={18} color="#208AEF" /><Text style={styles.editActionText}>{isArabic ? 'تعديل المورّد' : 'Edit Provider'}</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.statusAction, status === 'active' ? styles.deactivateAction : styles.activateAction]} onPress={() => setConfirmStatus(true)}><Ionicons name={status === 'active' ? 'pause-circle-outline' : 'checkmark-circle-outline'} size={18} color={status === 'active' ? '#B45309' : '#16794A'} /><Text style={[styles.statusActionText, status === 'active' ? styles.deactivateText : styles.activateText]}>{status === 'active' ? t('deactivate', language) : t('activate', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.editAction} onPress={() => onAddOffer(providerId)}><Ionicons name="add-circle-outline" size={18} color="#208AEF" /><Text style={styles.editActionText}>{isArabic ? 'إضافة عرض' : 'Add Offer'}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.editAction} onPress={() => onImportOffers(providerId)}><Ionicons name="document-text-outline" size={18} color="#208AEF" /><Text style={styles.editActionText}>{isArabic ? 'استيراد من Excel' : 'Import from Excel'}</Text></TouchableOpacity>
        </View>

        <View style={styles.section}><Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'المنتجات المرتبطه' : 'Associated Products'}</Text>{associatedProducts.length === 0 ? <Text style={[styles.emptyText, { textAlign }]}>{isArabic ? 'لا توجد منتجات مرتبطة.' : 'No associated products.'}</Text> : associatedProducts.map((offer) => <View key={offer.productId} style={styles.productRow}><Ionicons name="cube-outline" size={20} color="#208AEF" /><Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{offer.productName}</Text></View>)}</View>
        <View style={styles.section}><Text style={[styles.sectionTitle, { textAlign }]}>{isArabic ? 'العروض المرتبطه' : 'Associated Offers'}</Text>{offers.length === 0 ? <Text style={[styles.emptyText, { textAlign }]}>{isArabic ? 'لا توجد عروض مرتبطة.' : 'No associated offers.'}</Text> : offers.map((offer) => <TouchableOpacity key={offer.productId} style={styles.offerCard} onPress={() => onOfferSelected(providerId, offer.productId)}><ProductImage uri={offer.imageUrl} style={{ width: 64, height: 64, borderRadius: 12 }} /><Text style={[styles.productName, { textAlign }]}>{offer.productName}</Text><Text style={[styles.offerMeta, { textAlign }]}>{t('stockLabel', language)}: {offer.stockQuantity} • {t(offer.isAvailable ? 'active' : 'inactive', language)}</Text><View style={[styles.prices, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Text style={styles.consumer}>{offer.consumerPrice.toFixed(2)} {t('currencyEGP', language)}</Text><Text style={styles.pharmacist}>{offer.pharmacistPrice.toFixed(2)} {t('currencyEGP', language)}</Text><Text style={styles.discount}>-{offer.discountPercentage}%</Text></View></TouchableOpacity>)}</View>
      </ScrollView>
      <Modal visible={confirmStatus} transparent animationType="fade" onRequestClose={() => setConfirmStatus(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign }]}>{status === 'active' ? (isArabic ? 'تعطيل المورّد؟' : 'Deactivate provider?') : (isArabic ? 'تفعيل المورّد؟' : 'Activate provider?')}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmStatus(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButton} onPress={changeStatus} disabled={statusBusy}><Text style={styles.confirmText}>{statusBusy ? t('saving', language) : t('confirm', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </View>
  );
}

function InfoRow({ isArabic, icon, label, value }: { isArabic: boolean; icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) { const textDirection = isArabic ? 'rtl' : 'ltr'; const textAlign = isArabic ? 'right' : 'left'; return <View style={styles.infoRow}><Ionicons name={icon} size={18} color="#718096" /><View style={styles.infoText}><Text style={[styles.infoLabel, { textAlign, writingDirection: textDirection }]}>{label}</Text><Text style={[styles.infoValue, { textAlign, writingDirection: textDirection }]}>{value}</Text></View></View>; }
