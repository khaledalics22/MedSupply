import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { Order, OrderLineSnapshot } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache } from '../../state/layout_cache';
import { t } from '../../i18n';
import styles from './styles';

export default function AdminOrderDetailLayout({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const [order, setOrder] = useState<Order | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionType, setActionType] = useState<'approve' | 'reject' | 'complete' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const { approveOrder, rejectOrder, completeOrder, language } = useAppState();
  const { user } = useAuthState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const actionInFlightRef = useRef(false);

  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const orderCache = useLazyLayoutCache<Order | null | undefined>(
    `admin:order-detail:${orderId}:language=${isArabic ? 'ar' : 'en'}`,
    () => iocContainer.getDatabase().getOrderByIdAsync(orderId),
    { scope: accountScope, layoutId: 'admin:admin-order-detail' },
  );

  useEffect(() => {
    setLoading(orderCache.loading);
    setError(orderCache.error ? t('unableLoadOrderFallback', language) : '');
    if (orderCache.data != null) setOrder(orderCache.data);
  }, [orderCache.loading, orderCache.error, orderCache.data, language]);

  const groups = useMemo(() => {
    const result = new Map<string, { name: string; type: 'store' | 'manufacturer'; minimum: number; lines: OrderLineSnapshot[] }>();
    for (const line of order?.items ?? []) {
      const key = `${line.sellerType}-${line.sellerId}`;
      const existing = result.get(key);
      if (existing) existing.lines.push(line);
      else result.set(key, { name: line.sellerName, type: line.sellerType, minimum: line.minimumOrderValueSnapshot ?? 0, lines: [line] });
    }
    return Array.from(result.values());
  }, [order]);

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('loadingOrder', language)}</Text></View></View>;
  if (error) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('unableLoadOrder', language)}</Text></View><View style={{ padding: 16 }}><Text style={[styles.errorText, { textAlign, writingDirection: textDirection }]}>{error}</Text><TouchableOpacity style={styles.cancelButton} onPress={orderCache.refresh}><Text style={[styles.cancelText, { textAlign, writingDirection: textDirection }]}>{t('retry', language)}</Text></TouchableOpacity></View></View>;
  if (!order) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('orderNotFound', language)}</Text></View></View>;

  const submitAction = async () => {
    if (!actionType || submitting || actionInFlightRef.current) return;
    if (actionType === 'approve' && order.status !== 'pending') {
      setActionError(`Only pending orders can be confirmed (current status: ${order.status})`);
      return;
    }
    if (actionType === 'complete' && order.status !== 'confirmed') {
      setActionError(`Only confirmed orders can be completed (current status: ${order.status})`);
      return;
    }
    if (actionType === 'reject') {
      const trimmedReason = rejectionReason.trim();
      if (!trimmedReason) {
        setActionError(t('rejectionReasonRequired', language));
        return;
      }
      if (trimmedReason.length > 2000) {
        setActionError(t('unableRejectOrder', language));
        return;
      }
    }
    actionInFlightRef.current = true;
    setSubmitting(true);
    setActionError('');
    setActionFeedback('');
    const selectedAction = actionType;
    try {
      const result = selectedAction === 'approve'
        ? await approveOrder(order.id)
        : selectedAction === 'reject'
          ? await rejectOrder(order.id, rejectionReason)
          : await completeOrder(order.id);
      if (!result.success) {
        console.warn('[AdminOrderDetail] Order action failed', result.errors);
        const invalidTransition = result.errors.some((message) => message.startsWith('Only pending orders') || message.startsWith('Only confirmed orders') || message.startsWith('Unable to verify'));
        setActionError(invalidTransition
          ? selectedAction === 'approve' ? t('unableApproveOrder', language) : selectedAction === 'complete' ? t('unableCompleteOrder', language) : t('unableLoadOrderFallback', language)
          : result.errors.join('\n') || t('unableLoadOrderFallback', language));
        return;
      }
      if (result.refreshError) setActionError(t('unableLoadOrdersFallback', language));
    } finally {
      actionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('orderDetails', language)}</Text><View style={styles.headerSpace} /></View>
      <ScrollView contentContainerStyle={styles.content}>
        {actionFeedback ? <Text style={[styles.feedback, { textAlign, writingDirection: textDirection }]}>{actionFeedback}</Text> : null}
        {actionError ? <View style={styles.errorBox}><Text style={[styles.errorText, { textAlign, writingDirection: textDirection }]}>{actionError}</Text></View> : null}
        <View style={styles.infoCard}>
          <Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{order.id}</Text>
          <Text style={[styles.status, { textAlign, writingDirection: textDirection }]}>{t(order.status, language)}</Text>
          <Info language={language} label={t('pharmacistLabel', language)} value={order.customerName ?? t('pharmacistFallback', language)} />
          <Info language={language} label={t('pharmacyLabel', language)} value={order.pharmacyName ?? t('naLabel', language)} />
          <Info language={language} label={t('emailLabel', language)} value={order.pharmacistEmail ?? t('naLabel', language)} />
          <Info language={language} label={t('phoneLabel', language)} value={order.pharmacistPhone ?? t('naLabel', language)} />
          <Info language={language} label={t('orderDate', language)} value={formatDate(order.createdAt, language)} />
          {order.completedAt ? <Info language={language} label={t('completedDate', language)} value={formatDate(order.completedAt, language)} /> : null}
          <Info language={language} label={t('subtotalBeforeDiscount', language)} value={`${(order.subtotalAmount ?? order.totalPrice + order.totalDiscount).toFixed(2)} ${t('currencyEGP', language)}`} />
          <Info language={language} label={t('discountLabel', language)} value={`${order.totalDiscount.toFixed(2)} ${t('currencyEGP', language)}`} />
          <Info language={language} label={t('finalTotal', language)} value={`${order.totalPrice.toFixed(2)} ${t('currencyEGP', language)}`} />
          <Info language={language} label={t('totalQuantity', language)} value={String(order.totalItems)} />
          <Info language={language} label={t('lineCount', language)} value={String(order.lineCount ?? order.items.length)} />
          {order.rejectionReason ? <View style={styles.rejection}><Text style={[styles.rejectionLabel, { textAlign, writingDirection: textDirection }]}>{t('rejectionReason', language)}</Text><Text style={[styles.rejectionText, { textAlign, writingDirection: textDirection }]}>{order.rejectionReason}</Text></View> : null}
        </View>

        <Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('providerItems', language)}</Text>
        {groups.map((group) => {
          const subtotalBefore = group.lines.reduce((sum, line) => sum + (line.consumerPrice ?? line.unitPrice) * line.quantity, 0);
          const subtotalAfter = group.lines.reduce((sum, line) => sum + line.lineTotal, 0);
          const quantity = group.lines.reduce((sum, line) => sum + line.quantity, 0);
          return <View key={`${group.type}-${group.lines[0].sellerId}`} style={styles.providerCard}>
            <View style={[styles.providerHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              <View><Text style={[styles.providerName, { textAlign, writingDirection: textDirection }]}>{group.name}</Text><Text style={[styles.providerType, { textAlign, writingDirection: textDirection }]}>{t(group.type, language)}</Text></View>
              <Text style={[styles.providerSubtotal, { textAlign, writingDirection: textDirection }]}>{subtotalAfter.toFixed(2)} {t('currencyEGP', language)}</Text>
            </View>
            <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('minimum', language)}: {group.minimum.toFixed(2)} {t('currencyEGP', language)}</Text>
            <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('subtotalBeforeDiscount', language)}: {subtotalBefore.toFixed(2)} {t('currencyEGP', language)}</Text>
            <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('subtotalAfterDiscount', language)}: {subtotalAfter.toFixed(2)} {t('currencyEGP', language)}</Text>
            <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('quantityLabel', language)}: {quantity} • {t('items', language)}: {group.lines.length}</Text>
            {group.lines.map((line) => <View key={`${line.productId}-${line.sellerId}`} style={styles.line}>
              <Text style={[styles.productName, { textAlign, writingDirection: textDirection }]}>{line.productName}</Text>
              {line.dosage ? <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('dosageLabel', language)}: {line.dosage}</Text> : null}
              {line.packageSize ? <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('package', language)}: {line.packageSize}</Text> : null}
              {line.variant ? <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('variant', language)}: {line.variant}</Text> : null}
              {line.specialtyName ? <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('specialty', language)}: {line.specialtyName}</Text> : null}
              <View style={[styles.lineGrid, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('consumerLabel', language)}: {(line.consumerPrice ?? line.unitPrice).toFixed(2)} {t('currencyEGP', language)}</Text>
                <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('discountLabel', language)}: {line.discountPercentage}%</Text>
                <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('finalLabel', language)}: {(line.pharmacyPriceAfterDiscount ?? line.unitPrice).toFixed(2)} {t('currencyEGP', language)}</Text>
                <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('quantityLabel', language)}: {line.quantity}</Text>
              </View>
              <Text style={[styles.lineMeta, { textAlign, writingDirection: textDirection }]}>{t('lineBeforeDiscount', language)}: {((line.consumerPrice ?? line.unitPrice) * line.quantity).toFixed(2)} {t('currencyEGP', language)}</Text>
              <Text style={[styles.lineTotal, { textAlign, writingDirection: textDirection }]}>{t('lineAfterDiscount', language)}: {line.lineTotal.toFixed(2)} {t('currencyEGP', language)}</Text>
            </View>)}
          </View>;
        })}

        {order.status === 'pending' ? <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={styles.rejectButton} disabled={submitting} onPress={() => { setActionError(''); setActionFeedback(''); setRejectionReason(''); setActionType('reject'); }}><Text style={[styles.rejectText, { textAlign, writingDirection: textDirection }]}>{t('reject', language)}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.approveButton} disabled={submitting} onPress={() => { setActionError(''); setActionFeedback(''); setRejectionReason(''); setActionType('approve'); }}><Text style={[styles.approveText, { textAlign, writingDirection: textDirection }]}>{t('approve', language)}</Text></TouchableOpacity>
        </View> : order.status === 'confirmed' ? <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={styles.approveButton} disabled={submitting} onPress={() => { setActionError(''); setActionFeedback(''); setActionType('complete'); }}><Text style={[styles.approveText, { textAlign, writingDirection: textDirection }]}>{t('completeOrder', language)}</Text></TouchableOpacity>
        </View> : null}
      </ScrollView>

      <Modal visible={actionType !== null} transparent animationType="fade" onRequestClose={() => { if (!submitting) { setActionType(null); setRejectionReason(''); } }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{actionType === 'approve' ? t('approveEntireOrder', language) : actionType === 'reject' ? t('rejectEntireOrder', language) : t('completeEntireOrder', language)}</Text>
            <Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{actionType === 'approve' ? t('approveOrderStatus', language) : actionType === 'reject' ? t('rejectOrderStatus', language) : t('completeOrderStatus', language)}</Text>
            {actionError ? <Text style={[styles.errorText, { textAlign, writingDirection: textDirection }]}>{actionError}</Text> : null}
            {actionType === 'reject' ? <TextInput style={[styles.reasonInput, { textAlign, writingDirection: textDirection }]} placeholder={t('rejectionReason', language)} value={rejectionReason} onChangeText={(value) => { setRejectionReason(value); if (actionError) setActionError(''); }} multiline /> : null}
            <View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              <TouchableOpacity style={styles.cancelButton} disabled={submitting} onPress={() => { setActionType(null); setRejectionReason(''); setActionError(''); }}><Text style={[styles.cancelText, { textAlign, writingDirection: textDirection }]}>{t('cancel', language)}</Text></TouchableOpacity>
              <TouchableOpacity style={actionType === 'reject' ? styles.confirmReject : actionType === 'complete' ? styles.confirmComplete : styles.confirmApprove} disabled={submitting} onPress={() => void submitAction()}><Text style={[styles.confirmText, { textAlign, writingDirection: textDirection }]}>{submitting ? t('submitting', language) : actionType === 'approve' ? t('approve', language) : actionType === 'reject' ? t('reject', language) : t('complete', language)}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Info({ language, label, value }: { language: 'en' | 'ar'; label: string; value: string }) { const textDirection = language === 'ar' ? 'rtl' : 'ltr'; const textAlign = language === 'ar' ? 'right' : 'left'; return <View style={styles.infoRow}><Text style={[styles.infoLabel, { textAlign, writingDirection: textDirection }]}>{label}</Text><Text style={[styles.infoValue, { textAlign, writingDirection: textDirection }]}>{value}</Text></View>; }
function formatDate(date: string, language: 'en' | 'ar') { const parsed = new Date(date); return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString(language === 'ar' ? 'ar' : 'en'); }
