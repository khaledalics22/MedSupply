import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import FilterPanel from '../../components/filter_panel';
import type { Store } from '../../models/data_types';
import { iocContainer } from '../../models/ioc_container';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function StoreManagementLayout({ refreshToken = 0, onBack, onAddStore, onStoreSelected, feedback }: { refreshToken?: number; onBack: () => void; onAddStore: () => void; onStoreSelected: (storeId: string) => void; feedback?: string }) {
  const database = iocContainer.getDatabase();
  const { language } = useAppState();
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState(0);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [showFilters, setShowFilters] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    iocContainer.getDatabase().getStoresAsync(true)
      .then((items) => { if (active) setStores(items); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [version, refreshToken, language]);

  const filteredStores = stores.filter((store) => {
    const matchesStatus = statusFilter === 'all' || store.status === statusFilter;
    const matchesQuery = store.name.toLowerCase().includes(query.trim().toLowerCase());
    return matchesStatus && matchesQuery;
  });

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity>
        <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('storeManagement', language)}</Text>
        <TouchableOpacity style={styles.addButton} onPress={onAddStore}><Ionicons name="add" size={22} color="#FFFFFF" /></TouchableOpacity>
      </View>
      <View style={styles.searchRow}>
        <View style={[styles.searchContainer, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
          <Ionicons name="search" size={20} color="#718096" />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('searchStoresByName', language)} style={[styles.searchInput, { textAlign, writingDirection: textDirection }]} />
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setShowFilters((visible) => !visible)} accessibilityLabel={t('filter', language)} accessibilityRole="button"><Ionicons name="options" size={18} color="#208AEF" /></TouchableOpacity>
      </View>
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => setStatusFilter('all')} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'active', 'inactive'] as const).map((status) => (
          <TouchableOpacity key={status} style={[styles.filter, statusFilter === status && styles.filterActive]} onPress={() => setStatusFilter(status)}>
            <Text style={[styles.filterText, { writingDirection: textDirection }, statusFilter === status && styles.filterTextActive]}>{t(status, language)}</Text>
          </TouchableOpacity>
        ))}</View>
      </FilterPanel>
      {loading ? (
        <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingStores', language)}</Text>
      ) : error ? (
        <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('unableLoadStoresFallback', language)}</Text>
      ) : filteredStores.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="storefront-outline" size={38} color="#94A3B8" />
          <Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('noStoresFound', language)}</Text>
          <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('addStoreMarketplace', language)}</Text>
        </View>
      ) : (
        <FlatList
          data={filteredStores}
          extraData={version}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }: { item: Store }) => (
            <TouchableOpacity style={[styles.storeCard, { flexDirection: isArabic ? 'row-reverse' : 'row' }]} onPress={() => onStoreSelected(item.id)} activeOpacity={0.8}>
              <View style={styles.storeIcon}><Ionicons name="storefront-outline" size={22} color="#208AEF" /></View>
              <View style={styles.storeInfo}>
                <Text style={[styles.storeName, { textAlign, writingDirection: textDirection }]}>{item.name}</Text>
                <Text style={[styles.storeMeta, { textAlign, writingDirection: textDirection }]}>{item.contactPerson}</Text>
                <Text style={[styles.storeMeta, { textAlign, writingDirection: textDirection }]}>{item.phone}</Text>
                <Text style={[styles.storeMeta, { textAlign, writingDirection: textDirection }]} numberOfLines={1}>{item.address}</Text>
                <Text style={[styles.storeMeta, { textAlign, writingDirection: textDirection }]}>{t('viewProducts', language)}</Text>
              </View>
              <View style={[styles.status, item.status === 'active' ? styles.active : styles.inactive]}>
                <Text style={[styles.statusText, item.status === 'active' ? styles.activeText : styles.inactiveText]}>{`${t('status', language)}: ${t(item.status, language)}`}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
      {feedback ? <Text style={[styles.feedback, { textAlign, writingDirection: textDirection }]}>{feedback}</Text> : null}
    </View>
  );
}
