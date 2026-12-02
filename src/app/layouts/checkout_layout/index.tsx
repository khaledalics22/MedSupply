import { useRef, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t, type LanguageCode } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function CheckoutLayout({
  language,
  onBack,
  onComplete,
}: {
  language: LanguageCode;
  onBack: () => void;
  onComplete: () => void;
}) {
  const { cart, cartMutating, cartTotal, createOrder, refreshCartPricing } = useAppState();
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [changesReviewed, setChangesReviewed] = useState(false);
  const [issues, setIssues] = useState<Array<{ productId: string; productName: string; currentStock: number; requestedQuantity: number; reason: string; oldConsumerPrice?: number; currentConsumerPrice?: number; oldPharmacistPrice?: number; currentPharmacistPrice?: number; oldDiscount?: number; currentDiscount?: number }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const currency = t('currencyEGP', language);
  const insets = useSafeAreaInsets();

  const providerGroups = new Map<string, { name: string; type: 'store' | 'manufacturer'; items: typeof cart }>();
  cart.forEach((item) => {
    const key = `${item.sellerType}-${item.sellerId}`;
    const existing = providerGroups.get(key);
    if (existing) existing.items.push(item);
    else providerGroups.set(key, { name: item.sellerName, type: item.sellerType, items: [item] });
  });

  const handleReview = async () => {
    if (cartMutating || submittingRef.current || cart.length === 0) return;
    try {
      const changeIssues = await refreshCartPricing();
      setChangesReviewed(changeIssues.length === 0);
      setIssues(changeIssues);
      if (changeIssues.length === 0) setConfirmVisible(true);
    } catch {
      setIssues([{ productId: '', productName: t('cart', language), requestedQuantity: cart.length, currentStock: 0, reason: 'unavailable' }]);
    }
  };

  const handleConfirm = async () => {
    if (cartMutating || submittingRef.current || cart.length === 0) return;
    submittingRef.current = true; setSubmitting(true);
    try {
      const result = await createOrder();
      if (result.success) { setOrderConfirmed(true); setCreatedOrderId(result.orderId ?? null); setConfirmVisible(false); setIssues([]); }
      else setIssues(result.issues);
    } catch {
      setIssues([{ productId: '', productName: t('cart', language), requestedQuantity: cart.length, currentStock: 0, reason: 'unavailable' }]);
    } finally { submittingRef.current = false; setSubmitting(false); }
  };

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={onBack} style={styles.backButton} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('back', language)}><Ionicons name={isArabic ? 'arrow-forward' : 'arrow-back'} size={20} color="#208AEF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('checkout', language)}</Text>
      </View>

      {issues.length > 0 ? (
        <View style={styles.issuesBox}>
          <Text style={[styles.issuesTitle, { textAlign, writingDirection: textDirection }]}>{t('reviewCart', language)}</Text>
          {issues.map((issue) => (
            <Text key={`${issue.productName}-${issue.reason}`} style={[styles.issueText, { textAlign, writingDirection: textDirection }]}>
              • {issue.productName}: {issue.reason === 'insufficient-stock' ? t('requestedAvailable', language, { requested: issue.requestedQuantity, available: issue.currentStock }) : issue.reason === 'inactive-provider' ? t('providerInactiveIssue', language) : issue.reason === 'inactive-product' ? t('inactiveProductIssue', language) : issue.reason === 'price-change' ? `${t('consumerPriceChanged', language, { old: issue.oldConsumerPrice?.toFixed(2) ?? '', current: issue.currentConsumerPrice?.toFixed(2) ?? '' })}; ${t('pharmacistPriceChanged', language, { old: issue.oldPharmacistPrice?.toFixed(2) ?? '', current: issue.currentPharmacistPrice?.toFixed(2) ?? '' })}` : issue.reason === 'discount-change' ? t('discountChanged', language, { old: issue.oldDiscount ?? 0, current: issue.currentDiscount ?? 0 }) : t('productUnavailableIssue', language)}
            </Text>
          ))}
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.summaryCard}>
        <Text style={[styles.section, { textAlign, writingDirection: textDirection }]}>{t('orderSummary', language)}</Text>
        {cart.length === 0 ? <Text style={[styles.empty, { textAlign, writingDirection: textDirection }]}>{t('emptyCart', language)}</Text> : Array.from(providerGroups.values()).map((group) => {
          const subtotal = group.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
          return (
            <View key={`${group.type}-${group.items[0].sellerId}`} style={styles.providerGroup}>
              <View style={[styles.providerHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><View><Text style={[styles.providerName, { textAlign, writingDirection: textDirection }]}>{group.name}</Text><Text style={[styles.providerType, { textAlign, writingDirection: textDirection }]}>{group.type === 'store' ? t('store', language) : t('manufacturer', language)}</Text></View><Text style={styles.providerSubtotal}>{subtotal.toFixed(2)} {currency}</Text></View>
              {group.items.map((item) => (
                <View key={item.productId} style={[styles.row, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                  <View style={styles.checkoutItemInfo}><Text style={[styles.label, { textAlign, writingDirection: textDirection }]}>{item.productName}</Text>{item.dosage ? <Text style={[styles.checkoutDosage, { textAlign, writingDirection: textDirection }]}>{t('dosage', language)}: {item.dosage}</Text> : null}<Text style={[styles.checkoutMeta, { textAlign, writingDirection: textDirection }]}>{t('quantity', language)} {item.quantity} × {item.unitPrice.toFixed(2)} {currency} • -{item.discountPercentage}%</Text></View>
                  <Text style={styles.value}>{(item.unitPrice * item.quantity).toFixed(2)} {currency}</Text>
                </View>
              ))}
            </View>
          );
        })}
        <View style={[styles.totalRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Text style={[styles.totalLabel, { writingDirection: textDirection }]}>{t('total', language)}</Text><Text style={styles.totalValue}>{cartTotal.toFixed(2)} {currency}</Text></View>
      </ScrollView>

      <View style={{ paddingBottom: insets.bottom }}>
        <TouchableOpacity activeOpacity={0.8} disabled={submitting || cartMutating || cart.length === 0 || orderConfirmed} onPress={handleReview} style={[styles.confirmButton, (submitting || cartMutating || cart.length === 0 || orderConfirmed) && styles.confirmButtonDisabled]}><Text style={styles.confirmText}>{submitting ? t('placingOrder', language) : orderConfirmed ? t('orderPlaced', language) : t('placeOrder', language)}</Text></TouchableOpacity>
      </View>
      {orderConfirmed ? <View style={styles.confirmationMessage}><Text style={[styles.confirmationText, { textAlign, writingDirection: textDirection }]}>{t('thankYou', language)}</Text><Text style={[styles.confirmationText, { textAlign, writingDirection: textDirection }]}>{t('orderId', language)}: {createdOrderId}</Text></View> : null}

      <Modal visible={confirmVisible} transparent animationType="fade" onRequestClose={() => setConfirmVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('placeOrder', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('placeOrderModalInfo', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setConfirmVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmButtonModal} onPress={handleConfirm} disabled={submitting || cartMutating}><Text style={styles.confirmText}>{submitting ? t('placingEllipsis', language) : t('confirmPlaceOrder', language)}</Text></TouchableOpacity></View></View></View>
      </Modal>
    </View>
  );
}
