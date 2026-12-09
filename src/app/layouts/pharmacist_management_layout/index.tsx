import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';

import type { PharmacistAccountStatus, User } from '../../models/auth';
import { authService } from '../../models/auth_service';
import FilterPanel from '../../components/filter_panel';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function PharmacistManagementLayout({ onBack, onSelected, initialStatus }: { onBack: () => void; onSelected: (userId: string) => void; initialStatus?: 'all' | PharmacistAccountStatus }) {
  const { language } = useAppState();
  const [pharmacists, setPharmacists] = useState<User[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | PharmacistAccountStatus>(initialStatus ?? 'all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    authService.getPharmacists().then(setPharmacists).catch(() => setError(true)).finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase().replace(/\s+/g, ' ');
    return pharmacists.filter((pharmacist) => status === 'all' || pharmacist.accountStatus === status).filter((pharmacist) => {
      if (!normalized) return true;
      return [pharmacist.fullName, pharmacist.email, pharmacist.phone, pharmacist.pharmacyName].filter(Boolean).some((value) => String(value).toLowerCase().includes(normalized));
    });
  }, [pharmacists, query, status]);

  const pendingCount = pharmacists.filter((pharmacist) => pharmacist.accountStatus === 'pending').length;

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
      <FilterPanel visible={showFilters} onDismiss={() => setShowFilters(false)} title={t('filters', language)} clearLabel={t('clear', language)} applyLabel={t('apply', language)} onClear={() => setStatus('all')} onApply={() => setShowFilters(false)}>
        <View style={[styles.filters, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>{(['all', 'pending', 'approved', 'rejected', 'inactive'] as const).map((filter) => <TouchableOpacity key={filter} style={[styles.filter, status === filter && styles.filterActive]} onPress={() => setStatus(filter)}><Text style={[styles.filterText, { writingDirection: textDirection }, status === filter && styles.filterTextActive]}>{t(filter, language)}{filter === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}</Text></TouchableOpacity>)}</View>
      </FilterPanel>
      {loading ? <Text style={[styles.emptyText, { textAlign, writingDirection: textDirection }]}>{t('loadingPharmacists', language)}</Text> : error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{t('unableLoadPharmacists', language)}</Text> : (
        <FlatList
          data={filtered}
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
        />
      )}
    </View>
  );
}
