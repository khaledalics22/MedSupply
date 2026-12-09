import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';

import styles from './styles';

export type DropdownOption = {
  id: string;
};

export default function SearchablePaginatedDropdown<T extends DropdownOption>({
  label,
  placeholder,
  searchPlaceholder,
  emptyText,
  errorText,
  retryText,
  loadingText,
  selected,
  getOptionTitle,
  getOptionDetails,
  fetchPage,
  onSelect,
  disabled,
  isArabic,
}: {
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  errorText: string;
  retryText: string;
  loadingText: string;
  selected?: T;
  getOptionTitle: (item: T) => string;
  getOptionDetails: (item: T) => string;
  fetchPage: (offset: number, search: string) => Promise<T[]>;
  onSelect: (item: T) => void;
  disabled?: boolean;
  isArabic: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const requestRef = useRef(0);
  const pageSize = 25;
  const inFlightRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadFirst = async (searchText = debouncedSearch) => {
    inFlightRef.current = true;
    const requestId = ++requestRef.current;
    offsetRef.current = 0;
    setLoading(true);
    setError(false);
    try {
      const page = await fetchPage(0, searchText);
      if (requestId !== requestRef.current) return;
      setItems(page);
      setHasMore(page.length === pageSize);
    } catch {
      if (requestId === requestRef.current) setError(true);
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
        inFlightRef.current = false;
      }
    }
  };

  useEffect(() => {
    if (!visible) return;
    void loadFirst(debouncedSearch);
  }, [visible, debouncedSearch]);

  const loadMore = async () => {
    if (!visible || loading || loadingMore || inFlightRef.current || !hasMore) return;
    inFlightRef.current = true;
    const requestId = ++requestRef.current;
    const nextOffset = offsetRef.current + pageSize;
    setLoadingMore(true);
    setError(false);
    try {
      const page = await fetchPage(nextOffset, debouncedSearch);
      if (requestId !== requestRef.current) return;
      offsetRef.current = nextOffset;
      setItems((current) => {
        const existing = new Set(current.map((item) => item.id));
        return [...current, ...page.filter((item) => !existing.has(item.id))];
      });
      setHasMore(page.length === pageSize);
    } catch {
      if (requestId === requestRef.current) setError(true);
    } finally {
      if (requestId === requestRef.current) {
        setLoadingMore(false);
        inFlightRef.current = false;
      }
    }
  };

  const displayTitle = useMemo(() => selected ? getOptionTitle(selected) : '', [selected, getOptionTitle]);
  const displayDetails = useMemo(() => selected ? getOptionDetails(selected) : '', [selected, getOptionDetails]);

  return (
    <View>
      <TouchableOpacity
        disabled={disabled}
        style={[styles.closedSelector, disabled && styles.disabledSelector]}
        onPress={() => setVisible(true)}
        activeOpacity={0.8}
      >
        <View style={styles.closedText}>
          {selected ? (
            <>
              <Text numberOfLines={1} style={[styles.selectedTitle, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{displayTitle}</Text>
              {displayDetails ? <Text numberOfLines={2} style={[styles.selectedDetails, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{displayDetails}</Text> : null}
            </>
          ) : (
            <Text style={[styles.placeholder, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{placeholder}</Text>
          )}
        </View>
        <Ionicons name={disabled ? 'lock-closed-outline' : 'chevron-down'} size={20} color="#718096" />
      </TouchableOpacity>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.dropdownCard, { direction: isArabic ? 'rtl' : 'ltr' }]}>
            <View style={styles.dropdownHeader}>
              <Text style={[styles.dropdownTitle, { textAlign: isArabic ? 'right' : 'left' }]}>{label}</Text>
              <TouchableOpacity style={styles.closeButton} onPress={() => setVisible(false)}><Ionicons name="close" size={20} color="#64748B" /></TouchableOpacity>
            </View>
            <View style={[styles.searchBox, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
              <Ionicons name="search" size={18} color="#718096" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={searchPlaceholder}
                placeholderTextColor="#94A3B8"
                style={[styles.searchInput, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}
              />
            </View>
            {loading ? (
              <View style={styles.centerState}><ActivityIndicator size="small" color="#208AEF" /><Text style={styles.centerText}>{loadingText}</Text></View>
            ) : error ? (
              <View style={styles.centerState}><Ionicons name="alert-circle-outline" size={30} color="#BE123C" /><Text style={styles.errorText}>{errorText}</Text><TouchableOpacity style={styles.retryButton} onPress={() => void loadFirst(debouncedSearch)}><Text style={styles.retryText}>{retryText}</Text></TouchableOpacity></View>
            ) : (
              <FlatList
                data={items}
                keyExtractor={(item) => item.id}
                contentContainerStyle={items.length === 0 ? styles.emptyList : styles.list}
                onEndReached={loadMore}
                onEndReachedThreshold={0.25}
                ListEmptyComponent={<View style={styles.centerState}><Text style={styles.centerText}>{emptyText}</Text></View>}
                ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
                renderItem={({ item }) => {
                  const active = selected?.id === item.id;
                  return (
                    <TouchableOpacity
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => { onSelect(item); setVisible(false); }}
                      activeOpacity={0.8}
                    >
                      <View style={styles.optionText}>
                        <Text numberOfLines={2} style={[styles.optionTitle, active && styles.optionTitleActive, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{getOptionTitle(item)}</Text>
                        {getOptionDetails(item) ? <Text numberOfLines={3} style={[styles.optionDetails, { textAlign: isArabic ? 'right' : 'left', writingDirection: isArabic ? 'rtl' : 'ltr' }]}>{getOptionDetails(item)}</Text> : null}
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={20} color="#208AEF" /> : null}
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
