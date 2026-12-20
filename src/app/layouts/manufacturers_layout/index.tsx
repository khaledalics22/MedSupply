import { ActivityIndicator, FlatList, Image, Text, TouchableOpacity, View } from 'react-native';
import { useEffect, useRef, useState } from 'react';

import AppHeader from '../../components/app_header';
import SearchBar from '../../components/search_bar';
import { iocContainer } from '../../models/ioc_container';
import type { Factory } from '../../models/data_types';
import { t, type LanguageCode } from '../../i18n';
import styles from './styles';
import { useAppState } from '../../state/app_state';

const PAGE_SIZE = 25;

export default function ManufacturersLayout({ language, onBack, onManufacturerSelected }: { language: LanguageCode; onBack: () => void; onManufacturerSelected: (manufacturerId: string) => void }) {
  const database = iocContainer.getDatabase();
  const { offerInvalidationVersion } = useAppState();
  const [manufacturers, setManufacturers] = useState<Factory[]>([]);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);
  const textDirection = language === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (offset > 0 && inFlightRef.current) return;
      inFlightRef.current = true;
      const requestId = ++requestIdRef.current;
      if (offset === 0) setLoading(true); else setLoadingMore(true);
      setError(false);
      try {
        const page = await database.getEligibleManufacturerPageAsync(debouncedQuery, offset, PAGE_SIZE);
        if (!active || requestId !== requestIdRef.current) return;
        setManufacturers((current) => offset === 0
          ? page.manufacturers
          : [...current, ...page.manufacturers.filter((manufacturer) => !current.some((existing) => existing.id === manufacturer.id))]);
        setHasMore(page.hasMore);
      } catch (caught) {
        if (__DEV__) console.error('[DIAG][manufacturers] load failed', { query: debouncedQuery, offset, reason: caught instanceof Error ? caught.message : String(caught) });
        if (active && requestId === requestIdRef.current) setError(true);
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
  }, [database, debouncedQuery, offset, refreshVersion, offerInvalidationVersion]);

  const loadMore = () => {
    if (loading || loadingMore || inFlightRef.current || !hasMore) return;
    setOffset((current) => current + PAGE_SIZE);
  };

  const refresh = () => {
    setOffset(0);
    setHasMore(false);
    setRefreshVersion((value) => value + 1);
  };

  return (
    <View style={styles.container}>
      <AppHeader language={language} onBack={onBack} title={t('manufacturers', language)} />
      <View style={styles.searchRow}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t('searchManufacturersByName', language)}
          language={language}
        />
      </View>
      {loading ? <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{t('loadingManufacturers', language)}</Text> : null}
      {error ? (
        <View>
          <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{t('unableLoadFactories', language)}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={refresh}><Text style={styles.retryText}>{t('retry', language)}</Text></TouchableOpacity>
        </View>
      ) : null}
      <FlatList
        data={manufacturers}
        numColumns={2}
        keyExtractor={(item) => item.id}
        refreshing={loading && manufacturers.length > 0}
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color="#208AEF" style={{ marginVertical: 10 }} /> : undefined}
        ListEmptyComponent={!loading && !error ? (
          <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{t('noManufacturersAvailable', language)}</Text>
        ) : undefined}
        renderItem={({ item }) => (
          <TouchableOpacity activeOpacity={0.8} onPress={() => onManufacturerSelected(item.id)} style={styles.cardWrapper}>
            <View style={styles.card}>
              <Image source={{ uri: item.image ?? 'https://picsum.photos/seed/manufacturer/240' }} style={styles.image} />
              <Text style={[styles.name, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.name}</Text>
              <Text style={[styles.description, { textAlign: language === 'ar' ? 'right' : 'left', writingDirection: textDirection }]}>{item.description}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
