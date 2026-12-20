import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { PharmacistAccountStatus, User } from '../../models/auth';
import FilterPanel from '../../components/filter_panel';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache } from '../../state/layout_cache';
import { supabase } from '../../../lib/supabase';
import styles from './styles';

export default function PharmacistManagementLayout({ onBack, onSelected, initialStatus, onStatusChange }: { onBack: () => void; onSelected: (userId: string) => void; initialStatus?: 'all' | PharmacistAccountStatus; onStatusChange?: (status: 'all' | PharmacistAccountStatus) => void }) {
  const { language } = useAppState();
  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const [pharmacists, setPharmacists] = useState<User[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [status, setStatus] = useState<'all' | PharmacistAccountStatus>(initialStatus ?? 'all');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const inFlightRef = useRef(false);
  const PAGE_SIZE = 25;
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const pharmacistCache = useLazyLayoutCache<User[]>(
    `admin:pharmacists:query=${encodeURIComponent(debouncedQuery)}:status=${status}:offset=${offset}:size=${PAGE_SIZE}`,
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      let request = supabase
        .from('profiles')
        .select('id,full_name,email,phone,pharmacy_name,pharmacy_address,pharmacy_image_urls,area_id,role,account_status,rejection_reason,created_at')
        .eq('role', 'pharmacist')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (status !== 'all') request = request.eq('account_status', status);
      if (debouncedQuery) {
        const escaped = debouncedQuery.replace(/([%_])/g, '\\$1');
        request = request.or(`full_name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%,pharmacy_name.ilike.%${escaped}%`);
      }
      const { data, error: queryError } = await request;
      if (queryError) throw queryError;
      return (data ?? []).map((profile) => ({
        id: String(profile.id),
        fullName: String(profile.full_name ?? ''),
        email: String(profile.email ?? ''),
        phone: profile.phone == null ? undefined : String(profile.phone),
        pharmacyName: profile.pharmacy_name == null ? undefined : String(profile.pharmacy_name),
        pharmacyAddress: profile.pharmacy_address == null ? undefined : String(profile.pharmacy_address),
        role: 'pharmacist' as const,
        createdAt: String(profile.created_at ?? ''),
        accountStatus: String(profile.account_status) as PharmacistAccountStatus,
        rejectionReason: profile.rejection_reason == null ? undefined : String(profile.rejection_reason),
        pharmacyImageUrls: Array.isArray(profile.pharmacy_image_urls) ? profile.pharmacy_image_urls.map(String) : undefined,
      }));
    },
    { scope: accountScope, layoutId: 'admin:pharmacist-list' },
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setOffset(0);
  }, [debouncedQuery, status]);

  useEffect(() => {
    setLoading(pharmacistCache.loading);
    setLoadingMore(offset > 0 && pharmacistCache.loading);
    setError(pharmacistCache.error);
    if (pharmacistCache.data) {
      setPharmacists((current) => offset === 0 ? pharmacistCache.data ?? [] : [...current, ...((pharmacistCache.data ?? []).filter((item) => !current.some((existing) => existing.id === item.id)))])
      setHasMore((pharmacistCache.data ?? []).length === PAGE_SIZE);
    }
  }, [pharmacistCache.loading, pharmacistCache.error, pharmacistCache.data, offset]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(true);
    pharmacistCache.refresh();
  };

  const changeStatus = (nextStatus: 'all' | PharmacistAccountStatus) => {
    setStatus(nextStatus);
    onStatusChange?.(nextStatus);
  };

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('pharmacists', language)}</Text>
        <View style={styles.headerSpace} />
      </View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('searchPharmacist', language)} style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => changeStatus('all')} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'pending', 'approved', 'rejected', 'inactive'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, status === filter && styles.filterActive]} onPress={() => changeStatus(filter)}><Text style={[styles.filterText, { writingDirection: textDirection }, status === filter && styles.filterTextActive]}>{t(filter, language)}</Text></TouchableOpacity>)}</View>
      </FilterPanel>
      {loading ? <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingPharmacists', language)}</Text> : error ? <View style={styles.empty}><Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{t('unableLoadPharmacists', language)}</Text><TouchableOpacity style={styles.filter} onPress={refresh}><Text style={[styles.filterText, styles.filterTextActive]}>{t('retry', language)}</Text></TouchableOpacity></View> : (
        <FlatList
          data={pharmacists}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<View style={styles.empty}><Ionicons name="people-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noPharmacistsFound', language)}</Text></View>}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onSelected(item.id)} activeOpacity={0.8}>
              <View style={styles.icon}><Ionicons name="person-outline" size={22} color="#208AEF" /></View>
              <View style={styles.info}><Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{item.fullName}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.pharmacyName ?? t('pharmacyNotProvided', language)}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.email}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.phone ?? t('phoneUnavailable', language)}</Text><Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{t('registered', language)}: {new Date(item.createdAt).toLocaleDateString()}</Text></View>
              <View style={[styles.status, styles[`status_${item.accountStatus ?? 'pending'}`]]}><Text style={[styles.statusText, styles[`statusText_${item.accountStatus ?? 'pending'}`]]}>{t(item.accountStatus ?? 'pending', language)}</Text></View>
            </TouchableOpacity>
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.1}
          ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
          onRefresh={refresh}
          refreshing={loading && offset === 0 && pharmacists.length > 0}
        />
      )}
    </View>
  );
}
