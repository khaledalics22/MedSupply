import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { User } from '../../models/auth';
import { authService } from '../../models/auth_service';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function PharmacistDetailLayout({ pharmacistId, onBack }: { pharmacistId: string; onBack: () => void }) {
  const { orders, language } = useAppState();
  const [pharmacist, setPharmacist] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [approveVisible, setApproveVisible] = useState(false);
  const [rejectVisible, setRejectVisible] = useState(false);
  const [inactiveVisible, setInactiveVisible] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    authService.getPharmacists().then((items) => setPharmacist(items.find((item) => item.id === pharmacistId) ?? null)).catch(() => setError(t('unableLoadPharmacist', language))).finally(() => setLoading(false));
  }, [pharmacistId, language]);

  const refresh = async () => { const items = await authService.getPharmacists(); setPharmacist(items.find((item) => item.id === pharmacistId) ?? null); };
  const orderHistory = useMemo(() => orders.filter((order) => order.pharmacistId === pharmacistId), [orders, pharmacistId]);

  const approve = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'pending' || submitting) return;
    setSubmitting(true); setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'active'); await refresh(); setApproveVisible(false); setFeedback(t('pharmacistApproved', language)); }
    catch { setError(t('unableApprovePharmacist', language)); } finally { setSubmitting(false); }
  };

  const reject = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'pending' || submitting) return;
    if (!reason.trim()) { setError(t('rejectionReasonRequired', language)); return; }
    setSubmitting(true); setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'rejected', reason); await refresh(); setRejectVisible(false); setReason(''); setFeedback(t('pharmacistRejected', language)); }
    catch { setError(t('unableRejectPharmacist', language)); } finally { setSubmitting(false); }
  };

  const deactivate = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'active') return;
    setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'inactive'); await refresh(); setInactiveVisible(false); setFeedback(t('pharmacistDeactivated', language)); }
    catch { setError(t('unableDeactivatePharmacist', language)); }
  };

  const reactivate = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'inactive') return;
    setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'active'); await refresh(); setFeedback(t('pharmacistReactivated', language)); }
    catch { setError(t('unableReactivatePharmacist', language)); }
  };

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={[styles.loading, { textAlign, writingDirection: textDirection }]}>{t('loadingPharmacist', language)}</Text></View>;
  if (!pharmacist) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('pharmacistNotFound', language)}</Text></View></View>;

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('pharmacistDetails', language)}</Text><View style={styles.headerSpace} /></View>
      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <Text style={[styles.success, { textAlign, writingDirection: textDirection }]}>{feedback}</Text> : null}
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}

        <View style={styles.card}>
          <View style={[styles.identity, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><View style={styles.avatar}><Ionicons name="person-outline" size={30} color="#208AEF" /></View><View style={styles.identityText}><Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{pharmacist.fullName}</Text><Text style={[styles.statusText, { textAlign, writingDirection: textDirection }]}>{t(pharmacist.accountStatus ?? 'pending', language)}</Text></View></View>
          <Info language={language} label={t('email', language)} value={pharmacist.email} /><Info language={language} label={t('phone', language)} value={pharmacist.phone ?? t('unavailable', language)} /><Info language={language} label={t('registered', language)} value={new Date(pharmacist.createdAt).toLocaleString()} />
        </View>

        <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('pharmacyInformationLabel', language)}</Text><Info language={language} label={t('pharmacyNameLabel', language)} value={pharmacist.pharmacyName ?? t('notProvided', language)} /><Info language={language} label={t('address', language)} value={pharmacist.pharmacyAddress ?? t('notProvided', language)} /></View>
        {pharmacist.rejectionReason ? <View style={styles.rejection}><Text style={[styles.rejectionLabel, { textAlign, writingDirection: textDirection }]}>{t('rejectionReason', language)}</Text><Text style={[styles.rejectionText, { textAlign, writingDirection: textDirection }]}>{pharmacist.rejectionReason}</Text></View> : null}

        {pharmacist.accountStatus === 'pending' ? <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.rejectButton} onPress={() => setRejectVisible(true)}><Text style={styles.rejectText}>{t('reject', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.approveButton} onPress={() => setApproveVisible(true)}><Text style={styles.approveText}>{t('approve', language)}</Text></TouchableOpacity></View> : null}
        {pharmacist.accountStatus === 'active' ? <TouchableOpacity style={styles.inactiveButton} onPress={() => setInactiveVisible(true)}><Text style={styles.inactiveText}>{t('deactivateAccount', language)}</Text></TouchableOpacity> : null}
        {pharmacist.accountStatus === 'inactive' ? <TouchableOpacity style={styles.approveButton} onPress={() => void reactivate()}><Text style={styles.approveText}>{t('reactivateAccount', language)}</Text></TouchableOpacity> : null}

        <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('orderHistory', language)}</Text>{orderHistory.length === 0 ? <Text style={[styles.empty, { textAlign, writingDirection: textDirection }]}>{t('noOrdersFoundShort', language)}</Text> : orderHistory.map((order) => <View key={order.id} style={styles.orderRow}><Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{order.id}</Text><Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{t(order.status as 'pending' | 'approved' | 'rejected' | 'completed', language)} • {order.totalItems} {t('itemsLabel', language)} • {order.totalPrice.toFixed(2)} EGP</Text></View>)}</View>
        {pharmacist.accountDecisions?.length ? <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('decisionHistory', language)}</Text>{pharmacist.accountDecisions.map((decision, index) => <View key={`${decision.decidedAt}-${index}`} style={styles.orderRow}><Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{t(decision.status as 'pending' | 'approved' | 'rejected' | 'inactive' | 'reactivated', language)}</Text><Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{new Date(decision.decidedAt).toLocaleString()}</Text>{decision.reason ? <Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{t('reason', language)}: {decision.reason}</Text> : null}</View>)}</View> : null}
      </ScrollView>

      <Modal visible={approveVisible} transparent animationType="fade" onRequestClose={() => setApproveVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('approvePharmacistQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('approvePharmacistText', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setApproveVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmApprove} onPress={() => void approve()}><Text style={styles.confirmText}>{submitting ? t('pleaseWait', language) : t('approve', language)}</Text></TouchableOpacity></View></View></View></Modal>
      <Modal visible={rejectVisible} transparent animationType="fade" onRequestClose={() => setRejectVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('rejectPharmacistQuestion', language)}</Text><TextInput value={reason} onChangeText={setReason} placeholder={t('rejectionReason', language)} style={[styles.reasonInput, { textAlign, writingDirection: textDirection }]} multiline /><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setRejectVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmReject} onPress={() => void reject()}><Text style={styles.confirmText}>{submitting ? t('pleaseWait', language) : t('reject', language)}</Text></TouchableOpacity></View></View></View></Modal>
      <Modal visible={inactiveVisible} transparent animationType="fade" onRequestClose={() => setInactiveVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('deactivateAccountQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('deactivateAccountText', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setInactiveVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmReject} onPress={() => void deactivate()}><Text style={styles.confirmText}>{t('deactivate', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </View>
  );
}

function Info({ language, label, value }: { language: 'en' | 'ar'; label: string; value: string }) { const textDirection = language === 'ar' ? 'rtl' : 'ltr'; const textAlign = language === 'ar' ? 'right' : 'left'; return <View style={styles.infoRow}><Text style={[styles.infoLabel, { textAlign, writingDirection: textDirection }]}>{label}</Text><Text style={[styles.infoValue, { textAlign, writingDirection: textDirection }]}>{value}</Text></View>; }
