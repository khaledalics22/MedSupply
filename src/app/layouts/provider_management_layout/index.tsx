import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import { supabase } from '../../../lib/supabase';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { useLazyLayoutCache } from '../../state/layout_cache';
import { lt } from '../../utils/localization';
import styles from './styles';

export type UnifiedProvider = {
  id: string;
  providerType: 'store' | 'manufacturer';
  name: string;
  description: string;
  imageUrl: string;
  phone: string;
  email: string;
  contactPerson: string;
  rating: number | null;
  minimumOrderValue: number;
  certification: string;
  status: 'active' | 'inactive';
};

export default function ProviderManagementLayout({ onBack, onAdd, onEdit, onSelected }: { onBack: () => void; onAdd: () => void; onEdit: (providerId: string) => void; onSelected: (providerId: string) => void }) {
  const { language } = useAppState();
  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const [providers, setProviders] = useState<UnifiedProvider[]>([]);
  const [query, setQuery] = useState('');
  const [providerType, setProviderType] = useState<'all' | 'store' | 'manufacturer'>('all');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const providerCache = useLazyLayoutCache<UnifiedProvider[]>(
    `admin:providers:query=${encodeURIComponent(query.trim())}:type=${providerType}:status=${status}:limit=500`,
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      let request = supabase
        .from('providers')
        .select('id,provider_type,name,description,image_url,phone,email,contact_person,rating,minimum_order_value,certification,status')
        .is('deleted_at', null)
        .eq('status', status)
        .order('name', { ascending: true })
        .limit(500);
      if (providerType !== 'all') request = request.eq('provider_type', providerType);
      const normalized = query.trim();
      if (normalized) request = request.ilike('name', `%${normalized}%`);
      const { data, error: queryError } = await request;
      if (queryError) throw queryError;
      return (data ?? []).map((row) => ({
        id: String(row.id), providerType: String(row.provider_type) as 'store' | 'manufacturer', name: String(row.name ?? ''),
        description: String(row.description ?? ''), imageUrl: String(row.image_url ?? ''), phone: String(row.phone ?? ''),
        email: row.email == null ? '' : String(row.email), contactPerson: String(row.contact_person ?? ''),
        rating: row.rating == null ? null : Number(row.rating), minimumOrderValue: Number(row.minimum_order_value ?? 0),
        certification: String(row.certification ?? ''), status: String(row.status) as 'active' | 'inactive',
      }));
    },
    { scope: accountScope, layoutId: 'admin:provider-management' },
  );

  useEffect(() => {
    setLoading(providerCache.loading);
    setError(providerCache.error);
    if (providerCache.data) setProviders(providerCache.data);
  }, [providerCache.loading, providerCache.error, providerCache.data]);

  const title = lt('providerManagementTitle', language);

  return (
    <View style={[styles.container, { direction: textDirection }]}> 
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign }]}>{title}</Text>
        <TouchableOpacity style={styles.addButton} onPress={onAdd}><Ionicons name="add" size={22} color="#FFFFFF" /></TouchableOpacity>
      </View>
      <View style={[styles.searchRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('searchProviderByName', language)} placeholderTextColor="#94A3B8" style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((value) => !value)} accessibilityLabel={t('filter', language)}><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => { setProviderType('all'); setStatus('active'); }} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          {(['all', 'store', 'manufacturer'] as const).map((type) => <TouchableOpacity key={type} style={[styles.filter, providerType === type && styles.filterActive]} onPress={() => setProviderType(type)}><Text style={[styles.filterText, providerType === type && styles.filterTextActive]}>{type === 'all' ? t('allProviders', language) : type === 'store' ? t('store', language) : t('manufacturer', language)}</Text></TouchableOpacity>)}
        </View>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          {(['active', 'inactive'] as const).map((option) => <TouchableOpacity key={option} style={[styles.filter, status === option && styles.filterActive]} onPress={() => setStatus(option)}><Text style={[styles.filterText, status === option && styles.filterTextActive]}>{t(option, language)}</Text></TouchableOpacity>)}
        </View>
      </FilterPanel>

      {loading ? <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingEllipsis', language)}</Text> : error ? <View style={styles.emptyState}><Text style={[styles.emptyText, { textAlign }]}>{t('unableLoadProviders', language)}</Text><TouchableOpacity style={styles.retryButton} onPress={providerCache.refresh}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity></View> : (
        <FlatList
          data={providers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshing={loading}
          onRefresh={providerCache.refresh}
          ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="business-outline" size={38} color="#94A3B8" /><Text style={[styles.emptyTitle, { textAlign }]}>{lt('noProvidersFound', language)}</Text></View>}
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onSelected(item.id)} activeOpacity={0.8}>
              <View style={styles.icon}><Ionicons name={item.providerType === 'store' ? 'storefront-outline' : 'business-outline'} size={22} color="#208AEF" /></View>
              <View style={styles.info}>
                <Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{item.name}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.providerType === 'store' ? t('store', language) : t('manufacturer', language)}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{item.phone}{item.email ? ` • ${item.email}` : ''}</Text>
              </View>
              <View style={[styles.status, item.status === 'active' ? styles.statusActive : styles.statusInactive]}><Text style={[styles.statusText, item.status === 'active' ? styles.statusTextActive : styles.statusTextInactive]}>{t(item.status, language)}</Text></View>
              <TouchableOpacity style={styles.editButton} onPress={() => onEdit(item.id)}><Ionicons name="create-outline" size={18} color="#208AEF" /></TouchableOpacity>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}
