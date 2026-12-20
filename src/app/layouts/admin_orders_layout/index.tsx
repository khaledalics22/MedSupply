import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { OrderStatus } from '../../models/data_types';
import { supabase } from '../../../lib/supabase';
import FilterPanel from '../../components/filter_panel';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache, writeLayoutCache } from '../../state/layout_cache';
import { lt } from '../../utils/localization';
import styles from './styles';

type ProviderOrderGroup = {
  key: string;
  name: string;
  type: 'store' | 'manufacturer';
  minimum: number;
  subtotalBefore: number;
  subtotalAfter: number;
  quantity: number;
  lines: Array<{ productId: string; productName: string; quantity: number; consumerPrice: number; pharmacistPrice: number; discountPercentage: number; lineTotal: number }>;
};

type AdminOrderRow = {
  id: string;
  customerName: string;
  status: OrderStatus;
  createdAt: string;
  totalItems: number;
  totalPrice: number;
  subtotalAmount: number;
  groups: ProviderOrderGroup[];
};

function currentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const mm = String(month + 1).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export default function AdminOrdersLayout({
  onBack,
  onOrderSelected,
  initialStatus,
  initialStatuses,
  initialStartDate,
  initialEndDate,
  initialSearch,
  onFiltersChange,
}: {
  onBack: () => void;
  onOrderSelected: (orderId: string) => void;
  initialStatus?: 'all' | OrderStatus;
  initialStatuses?: OrderStatus[];
  initialStartDate?: string;
  initialEndDate?: string;
  initialSearch?: string;
  onFiltersChange?: (statuses: OrderStatus[], startDate: string, endDate: string, search: string) => void;
}) {
  const { language } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';
  const defaultRange = currentMonthRange();
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [statusFilters, setStatusFilters] = useState<OrderStatus[]>(
    initialStatuses ?? (initialStatus && initialStatus !== 'all' ? [initialStatus] : []),
  );
  const [startDate, setStartDate] = useState(initialStartDate ?? defaultRange.start);
  const [endDate, setEndDate] = useState(initialEndDate ?? defaultRange.end);
  const [searchQuery, setSearchQuery] = useState(initialSearch ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState((initialSearch ?? '').trim());
  const [dateError, setDateError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const PAGE_SIZE = 25;

  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const ordersCacheKey = `admin:orders:statuses=${statusFilters.join(',')}:start=${startDate}:end=${endDate}:query=${encodeURIComponent(debouncedSearch)}:size=${PAGE_SIZE}`;
  const ordersCache = useLazyLayoutCache<{ orders: AdminOrderRow[]; hasMore: boolean }>(
    ordersCacheKey,
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) return { orders: [], hasMore: false };
      let request = supabase.from('orders').select('id,pharmacist_id,status,subtotal,total,created_at,profiles:pharmacist_id(full_name, pharmacy_name, email, phone)').gte('created_at', `${startDate}T00:00:00.000Z`).lte('created_at', `${endDate}T23:59:59.999Z`).order('created_at', { ascending: false }).order('id', { ascending: true }).range(0, PAGE_SIZE - 1);
      if (statusFilters.length > 0) request = request.in('status', statusFilters);
      const { data, error } = await request;
      if (error) throw error;
      const rows = data ?? [];
      if (rows.length === 0) return { orders: [], hasMore: false };
      const orderIds = rows.map((row) => String(row.id));
      const { data: itemRows, error: itemsError } = await supabase.from('order_items').select('order_id,provider_id,product_id,quantity,product_name_snapshot,provider_name_snapshot,consumer_price_snapshot,discount_percentage_snapshot,pharmacist_price_snapshot,line_total').in('order_id', orderIds);
      if (itemsError) throw itemsError;
      const providerIds = Array.from(new Set((itemRows ?? []).map((item) => String(item.provider_id)).filter(Boolean)));
      let providerRows: Array<Record<string, unknown>> = [];
      if (providerIds.length > 0) {
        const { data, error: providersError } = await supabase.from('providers').select('id,name,provider_type').in('id', providerIds);
        if (providersError) throw providersError;
        providerRows = data ?? [];
      }
      const providerMap = new Map(providerRows.map((provider) => [String(provider.id), { name: String(provider.name ?? lt('unknownProvider', language)), type: String(provider.provider_type) === 'manufacturer' ? 'manufacturer' as const : 'store' as const }]));
      const mapped = rows.map((row) => {
        const profileData = row.profiles as unknown;
        const profile = Array.isArray(profileData) ? profileData[0] as Record<string, unknown> | undefined : profileData as Record<string, unknown> | undefined;
        const groups = new Map<string, ProviderOrderGroup>();
        for (const item of (itemRows ?? []).filter((candidate) => String(candidate.order_id) === String(row.id))) {
          const providerId = String(item.provider_id); const provider = providerMap.get(providerId);
          const providerName = provider?.name ?? String(item.provider_name_snapshot ?? lt('unknownProvider', language));
          const providerType = provider?.type ?? 'store'; const key = `${providerType}-${providerId}`;
          const quantity = Number(item.quantity ?? 0); const consumerPrice = Number(item.consumer_price_snapshot ?? 0); const pharmacistPrice = Number(item.pharmacist_price_snapshot ?? 0); const lineTotal = Number(item.line_total ?? pharmacistPrice * quantity);
          const line = { productId: String(item.product_id ?? ''), productName: String(item.product_name_snapshot ?? ''), quantity, consumerPrice, pharmacistPrice, discountPercentage: Number(item.discount_percentage_snapshot ?? 0), lineTotal };
          const existing = groups.get(key);
          if (existing) { existing.lines.push(line); existing.quantity += quantity; existing.subtotalBefore += consumerPrice * quantity; existing.subtotalAfter += lineTotal; }
          else groups.set(key, { key, name: providerName, type: providerType, minimum: 0, subtotalBefore: consumerPrice * quantity, subtotalAfter: lineTotal, quantity, lines: [line] });
        }
        const providerGroups = Array.from(groups.values());
        return { id: String(row.id), customerName: profile?.full_name ? String(profile.full_name) : t('pharmacistFallback', language), status: String(row.status) as OrderStatus, createdAt: String(row.created_at ?? ''), totalItems: providerGroups.reduce((sum, group) => sum + group.quantity, 0), totalPrice: Number(row.total ?? 0), subtotalAmount: Number(row.subtotal ?? 0), groups: providerGroups };
      });
      return { orders: mapped, hasMore: mapped.length === PAGE_SIZE };
    },
    { scope: accountScope, layoutId: 'admin:admin-orders' },
  );

  useEffect(() => {
    setLoading(ordersCache.loading);
    setError(ordersCache.error ? t('unableLoadOrdersFallback', language) : '');
    if (ordersCache.data) {
      setOrders(ordersCache.data.orders);
      setHasMore(ordersCache.data.hasMore);
      setOffset(0);
    }
  }, [ordersCache.loading, ordersCache.error, ordersCache.data, language]);

  const notifyFilterChange = (statuses: OrderStatus[], nextStart: string, nextEnd: string) => {
    onFiltersChange?.(statuses, nextStart, nextEnd, searchQuery);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (offset === 0) return;
      if (!isValidDate(startDate) || !isValidDate(endDate)) {
        setDateError(lt('invalidDateRange', language));
        setLoading(false);
        setLoadingMore(false);
        setOrders([]);
        return;
      }
      if (startDate > endDate) {
        setDateError(lt('invalidDateOrder', language));
        setLoading(false);
        setLoadingMore(false);
        setOrders([]);
        return;
      }
      setDateError('');
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError('');
      let queryStage = 'orders';
      let matchingOrderIds: string[] = [];
      try {
        if (!supabase) throw new Error('Supabase is not configured.');
        let request = supabase
          .from('orders')
          .select('id,pharmacist_id,status,subtotal,total,created_at,profiles:pharmacist_id(full_name, pharmacy_name, email, phone)')
          .gte('created_at', `${startDate}T00:00:00.000Z`)
          .lte('created_at', `${endDate}T23:59:59.999Z`)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        if (statusFilters.length > 0) request = request.in('status', statusFilters);
        if (matchingOrderIds.length > 0) request = request.in('id', matchingOrderIds);

        const { data, error: queryError } = await request;
        if (queryError) throw queryError;
        if (!active || requestId !== requestIdRef.current) return;

        const rows = data ?? [];
        if (rows.length === 0) {
          setOrders((current) => offset === 0 ? [] : current);
          setHasMore(false);
          setError('');
          return;
        }

        const orderIds = rows.map((row) => String(row.id));
        queryStage = 'order_items';
        const { data: itemRows, error: itemsError } = await supabase
          .from('order_items')
          .select('order_id,provider_id,product_id,quantity,product_name_snapshot,provider_name_snapshot,consumer_price_snapshot,discount_percentage_snapshot,pharmacist_price_snapshot,line_total')
          .in('order_id', orderIds);
        if (itemsError) throw itemsError;

        queryStage = 'providers';
        const providerIds = Array.from(new Set((itemRows ?? []).map((item) => String(item.provider_id)).filter(Boolean)));
        let providerRows: Array<Record<string, unknown>> = [];
        if (providerIds.length > 0) {
          const { data: providerData, error: providersError } = await supabase
            .from('providers')
            .select('id,name,provider_type')
            .in('id', providerIds);
          if (providersError) throw providersError;
          providerRows = providerData ?? [];
        }

        if (!active || requestId !== requestIdRef.current) return;

        const providerMap = new Map(providerRows.map((provider) => [
          String(provider.id),
          {
            name: String(provider.name ?? lt('unknownProvider', language)),
            type: String(provider.provider_type) === 'manufacturer' ? 'manufacturer' as const : 'store' as const,
          },
        ]));

        const mapped = rows.map((row) => {
          const profileData = row.profiles as unknown;
          const profile = Array.isArray(profileData) ? profileData[0] as Record<string, unknown> | undefined : profileData as Record<string, unknown> | undefined;
          const rowsForOrder = (itemRows ?? []).filter((item) => String(item.order_id) === String(row.id));
          const providerGroups = new Map<string, ProviderOrderGroup>();

          for (const item of rowsForOrder) {
            const providerId = String(item.provider_id);
            const provider = providerMap.get(providerId);
            const providerName = provider?.name ?? String(item.provider_name_snapshot ?? lt('unknownProvider', language));
            const providerType = provider?.type ?? 'store';
            const key = `${providerType}-${providerId}`;
            const quantity = Number(item.quantity ?? 0);
            const consumerPrice = Number(item.consumer_price_snapshot ?? 0);
            const pharmacistPrice = Number(item.pharmacist_price_snapshot ?? 0);
            const lineTotal = Number(item.line_total ?? pharmacistPrice * quantity);
            const line = {
              productId: String(item.product_id ?? ''),
              productName: String(item.product_name_snapshot ?? ''),
              quantity,
              consumerPrice,
              pharmacistPrice,
              discountPercentage: Number(item.discount_percentage_snapshot ?? 0),
              lineTotal,
            };

            const existing = providerGroups.get(key);
            if (existing) {
              existing.lines.push(line);
              existing.quantity += quantity;
              existing.subtotalBefore += consumerPrice * quantity;
              existing.subtotalAfter += lineTotal;
            } else {
              providerGroups.set(key, {
                key,
                name: providerName,
                type: providerType,
                minimum: 0,
                subtotalBefore: consumerPrice * quantity,
                subtotalAfter: lineTotal,
                quantity,
                lines: [line],
              });
            }
          }

          const groups = Array.from(providerGroups.values());
          return {
            id: String(row.id),
            customerName: profile?.full_name ? String(profile.full_name) : t('pharmacistFallback', language),
            status: String(row.status) as OrderStatus,
            createdAt: String(row.created_at ?? ''),
            totalItems: groups.reduce((sum, group) => sum + group.quantity, 0),
            totalPrice: Number(row.total ?? 0),
            subtotalAmount: Number(row.subtotal ?? 0),
            groups,
          };
        });

        setOrders((current) => {
          const accumulated = offset === 0 ? mapped : [...current, ...mapped];
          void writeLayoutCache(`${accountScope}:${ordersCacheKey}`, { orders: accumulated, hasMore: mapped.length === PAGE_SIZE });
          return accumulated;
        });
        setHasMore(mapped.length === PAGE_SIZE);
      } catch (caught) {
        const dbError = caught as { message?: string; code?: string; details?: string; hint?: string };
        console.error('[AdminOrdersLayout] Supabase query failed', {
          stage: queryStage,
          message: dbError?.message,
          code: dbError?.code,
          details: dbError?.details,
          hint: dbError?.hint,
        });
        if (active && requestId === requestIdRef.current) {
          setError(t('unableLoadOrdersFallback', language));
        }
      } finally {
        if (active && requestId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
          inFlightRef.current = false;
        }
      }
    };
    void load();
    return () => { active = false; };
  }, [statusFilters, startDate, endDate, debouncedSearch, offset, isArabic]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore || dateError) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(true);
    ordersCache.refresh();
  };

  const toggleStatus = (status: OrderStatus) => {
    setStatusFilters((current) => {
      const next = current.includes(status) ? current.filter((value) => value !== status) : [...current, status];
      setOffset(0);
      notifyFilterChange(next, startDate, endDate);
      return next;
    });
  };

  const clearFilters = () => {
    setStatusFilters([]);
    setOffset(0);
    notifyFilterChange([], startDate, endDate);
  };

  const updateStartDate = (value: string) => {
    setStartDate(value);
    setOffset(0);
    notifyFilterChange(statusFilters, value, endDate);
  };

  const updateEndDate = (value: string) => {
    setEndDate(value);
    setOffset(0);
    notifyFilterChange(statusFilters, startDate, value);
  };

  const updateSearch = (value: string) => {
    setSearchQuery(value);
    setOffset(0);
    notifyFilterChange(statusFilters, startDate, endDate);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchQuery.trim();
      setDebouncedSearch((current) => {
        if (current !== next) setOffset(0);
        return next;
      });
      onFiltersChange?.(statusFilters, startDate, endDate, searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('orderManagement', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput
            value={searchQuery}
            onChangeText={(value) => {
              setSearchQuery(value);
              if (!value.trim()) {
                setDebouncedSearch('');
                setOffset(0);
                onFiltersChange?.(statusFilters, startDate, endDate, '');
              }
            }}
            placeholder={t('searchOrderProviderOrProduct' as never, language)}
            placeholderTextColor="#94A3B8"
            style={[styles.searchInput, { textAlign, writingDirection: textDirection }]}
          />
          {searchQuery ? <TouchableOpacity onPress={() => { setSearchQuery(''); setDebouncedSearch(''); setOffset(0); onFiltersChange?.(statusFilters, startDate, endDate, ''); }} accessibilityLabel={t('clear', language)}><Ionicons name="close-circle" size={20} color="#94A3B8" /></TouchableOpacity> : null}
        </View>
      </View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
          <Ionicons name="calendar-outline" size={20} color="#718096" />
          <Text style={[styles.dateSummary, { textAlign, writingDirection: textDirection }]}>{startDate} — {endDate}</Text>
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>
      <FilterPanel
        visible={showFilters}
        onDismiss={() => setShowFilters(false)}
        title={t('filters', language)}
        clearLabel={t('clear', language)}
        applyLabel={t('apply', language)}
        onClear={clearFilters}
        onApply={() => setShowFilters(false)}
      >
        <Text style={[styles.filterSectionLabel, { textAlign, writingDirection: textDirection }]}>{t('statuses', language)}</Text>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
          {(['pending', 'confirmed', 'rejected', 'completed', 'cancelled'] as OrderStatus[]).map((status) => (
            <TouchableOpacity key={status} style={[styles.filter, statusFilters.includes(status) && styles.filterActive]} onPress={() => toggleStatus(status)}>
              <Text style={[styles.filterText, statusFilters.includes(status) && styles.filterTextActive, { writingDirection: textDirection }]}>{t(status, language)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[styles.filterSectionLabel, { textAlign, writingDirection: textDirection }]}>{t('dateRange', language)}</Text>
        <View style={[styles.dateRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
          <View style={styles.dateField}><Text style={[styles.dateLabel, { textAlign, writingDirection: textDirection }]}>{t('startDate', language)}</Text><TextInput value={startDate} onChangeText={updateStartDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" style={[styles.dateInput, { textAlign, writingDirection: textDirection }]} /></View>
          <View style={styles.dateField}><Text style={[styles.dateLabel, { textAlign, writingDirection: textDirection }]}>{t('endDate', language)}</Text><TextInput value={endDate} onChangeText={updateEndDate} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" style={[styles.dateInput, { textAlign, writingDirection: textDirection }]} /></View>
        </View>
        {dateError ? <Text style={[styles.dateError, { textAlign, writingDirection: textDirection }]}>{dateError}</Text> : null}
      </FilterPanel>

      {loading ? <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingOrders', language)}</Text> : error ? (
        <View style={styles.empty}><Ionicons name="alert-circle-outline" size={38} color="#BE123C" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('unableLoadOrders', language)}</Text><TouchableOpacity style={styles.filter} onPress={refresh}><Text style={styles.filterText}>{t('retry', language)}</Text></TouchableOpacity></View>
      ) : dateError ? (
        <View style={styles.empty}><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{dateError}</Text></View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(order) => order.id}
          contentContainerStyle={styles.list}
          refreshing={loading && orders.length > 0}
          onRefresh={refresh}
          onEndReached={loadMore}
          onEndReachedThreshold={0.1}
          ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
          ListEmptyComponent={<View style={styles.empty}><Ionicons name="receipt-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noOrdersFound', language)}</Text><Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('tryOrderFilter', language)}</Text></View>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={[styles.cardHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
                <View style={styles.orderIdentity}>
                  <Text style={[styles.orderLabel, { textAlign, writingDirection: textDirection }]}>{t('orderId', language)}</Text>
                  <Text numberOfLines={1} style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{item.id}</Text>
                </View>
                <StatusBadge status={item.status} language={language} />
              </View>

              <View style={[styles.customerBlock, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                <View style={styles.summaryField}>
                  <Text style={[styles.fieldLabel, { textAlign, writingDirection: textDirection }]}>{t('pharmacist', language)}</Text>
                  <Text style={[styles.customer, { textAlign, writingDirection: textDirection }]}>{item.customerName}</Text>
                </View>
                <View style={styles.summaryField}>
                  <Text style={[styles.fieldLabel, { textAlign, writingDirection: textDirection }]}>{t('orderDate', language)}</Text>
                  <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{formatDate(item.createdAt, language)}</Text>
                </View>
              </View>

              <View style={[styles.cardFooter, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.totalItems} {t('itemCount', language)}</Text>
                <Text style={[styles.total, { textAlign, writingDirection: textDirection }]}>{item.totalPrice.toFixed(2)} {t('currencyEGP', language)}</Text>
              </View>

              {item.groups.map((group) => (
                <TouchableOpacity key={group.key} style={styles.providerCard} onPress={() => onOrderSelected(item.id)} activeOpacity={0.8}>
                  <View style={[styles.providerHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
                    <View style={styles.providerInfo}><Text style={[styles.providerName, { textAlign, writingDirection: textDirection }]}>{group.name}</Text><Text style={[styles.providerType, { textAlign, writingDirection: textDirection }]}>{t(group.type, language)}</Text></View>
                    <Text style={[styles.providerSubtotal, { textAlign, writingDirection: textDirection }]}>{group.subtotalAfter.toFixed(2)} {t('currencyEGP', language)}</Text>
                  </View>
                  <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('quantityLabel', language)}: {group.quantity} • {t('items', language)}: {group.lines.length}</Text>
                  {group.lines.map((line) => (
                    <View key={line.productId} style={styles.lineSummary}>
                      <Text style={[styles.lineName, { textAlign, writingDirection: textDirection }]}>{line.productName}</Text>
                      <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('quantityLabel', language)}: {line.quantity} • {t('discountLabel', language)}: {line.discountPercentage}%</Text>
                      <Text style={[styles.lineTotal, { textAlign, writingDirection: textDirection }]}>{line.lineTotal.toFixed(2)} {t('currencyEGP', language)}</Text>
                    </View>
                  ))}
                </TouchableOpacity>
              ))}

              <TouchableOpacity style={styles.detailsButton} onPress={() => onOrderSelected(item.id)} activeOpacity={0.8}>
                <Ionicons name="eye-outline" size={18} color="#208AEF" />
                <Text style={styles.detailsButtonText}>{lt('viewOrderDetails', language)}</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </View>
  );
}

function StatusBadge({ status, language }: { status: OrderStatus; language: 'en' | 'ar' }) {
  return <View style={[styles.status, styles[`status_${status}`] as any]}><Text style={[styles.statusText, styles[`statusText_${status}`] as any]}>{t(status, language)}</Text></View>;
}

function formatDate(date: string, language: 'en' | 'ar') {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString(language === 'ar' ? 'ar' : 'en');
}
