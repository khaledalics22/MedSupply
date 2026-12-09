import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { Order, OrderStatus } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import FilterPanel from '../../components/filter_panel';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function AdminOrdersLayout({ onBack, onOrderSelected, initialStatus }: { onBack: () => void; onOrderSelected: (orderId: string) => void; initialStatus?: 'all' | OrderStatus }) {
  const { language } = useAppState(); const isArabic = language === 'ar'; const textDirection = isArabic ? 'rtl' : 'ltr'; const textAlign = isArabic ? 'right' : 'left';
  const [orders, setOrders] = useState<Order[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [refreshVersion, setRefreshVersion] = useState(0); const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>(initialStatus ?? 'all'); const [query, setQuery] = useState(''); const [showFilters, setShowFilters] = useState(false);

  useEffect(() => { let active = true; setLoading(true); setError(''); iocContainer.getDatabase().getAllOrdersAsync().then((items) => { if (active) setOrders(items); }).catch(() => { if (active) setError(t('unableLoadOrdersFallback', language)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [refreshVersion, language]);
  const filtered = useMemo(() => { const normalized = query.trim().toLowerCase(); return orders.filter((order) => statusFilter === 'all' || order.status === statusFilter).filter((order) => !normalized || order.id.toLowerCase().includes(normalized) || (order.customerName ?? '').toLowerCase().includes(normalized)); }, [orders, statusFilter, query]);

  return <View style={[styles.container, { direction: textDirection }]}>
    <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('orderManagement', language)}</Text><View style={styles.headerSpace} /></View>
    <View style={styles.searchRow}>
      <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <Ionicons name="search" size={20} color="#718096" />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('searchOrderOrPharmacist', language)} placeholderTextColor="#94A3B8" style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
      </View>
      <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
    </View>
    <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => { setStatusFilter('all'); setQuery(''); }} onApply={() => setShowFilters(false)}><View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'pending', 'confirmed', 'rejected', 'completed', 'cancelled'] as const).map((status) => { const count = status === 'all' ? orders.length : orders.filter((order) => order.status === status).length; return <TouchableOpacity key={status} style={[styles.filter, statusFilter === status && styles.filterActive]} onPress={() => setStatusFilter((current) => current === status ? 'all' : status)}><Text style={[styles.filterText, statusFilter === status && styles.filterTextActive, { writingDirection: textDirection }]}>{status === 'all' ? t('allOrders', language) : t(status, language)} ({count})</Text></TouchableOpacity>; })}</View></FilterPanel>
    {loading ? <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingOrders', language)}</Text> : error ? <View style={styles.empty}><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('unableLoadOrders', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{error}</Text><TouchableOpacity style={styles.filter} onPress={() => setRefreshVersion((value) => value + 1)}><Text style={[styles.filterText, { textAlign, writingDirection: textDirection }]}>{t('retry', language)}</Text></TouchableOpacity></View> : null}
    {!loading && !error ? <FlatList data={filtered} keyExtractor={(order) => order.id} contentContainerStyle={styles.list} ListEmptyComponent={<View style={styles.empty}><Ionicons name="receipt-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noOrdersFound', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('tryOrderFilter', language)}</Text></View>} renderItem={({ item }: { item: Order }) => <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onOrderSelected(item.id)} activeOpacity={0.8}><View style={[styles.cardHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{item.id}</Text><StatusBadge status={item.status} language={language} /></View><Text style={[styles.customer, { textAlign, writingDirection: textDirection }]}>{item.customerName ?? t('pharmacistFallback', language)}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{formatDate(item.createdAt, language)}</Text><View style={[styles.cardFooter, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.totalItems} {t('itemCount', language)}</Text><Text style={[styles.total, { textAlign, writingDirection: textDirection }]}>{item.totalPrice.toFixed(2)} {t('currencyEGP', language)}</Text></View></TouchableOpacity>} /> : null}
  </View>;
}

function StatusBadge({ status, language }: { status: OrderStatus; language: 'en' | 'ar' }) { return <View style={[styles.status, styles[`status_${status}`] as any]}><Text style={[styles.statusText, styles[`statusText_${status}`] as any]}>{t(status, language)}</Text></View>; }
function formatDate(date: string, language: 'en' | 'ar') { const parsed = new Date(date); return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString(language === 'ar' ? 'ar' : 'en'); }
