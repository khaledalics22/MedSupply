import { StyleSheet } from 'react-native';
import { APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F8FF' },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center', paddingHorizontal: 8 }, headerSpace: { width: 40 },
  searchRow: { marginHorizontal: 16, marginVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchContainer: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', alignItems: 'center', paddingHorizontal: 12 },
  searchInput: { flex: 1, height: '100%', color: '#102A43', paddingHorizontal: 8 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 16, marginBottom: 8 }, filter: { borderRadius: 10, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', paddingHorizontal: 9, paddingVertical: 7 }, filterActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, filterText: { color: '#64748B', fontSize: 12, textTransform: 'capitalize', fontWeight: '800' }, filterTextActive: { color: '#208AEF' },
  list: { paddingHorizontal: 16, paddingBottom: 24 }, card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5EDF7', padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center' }, icon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#EEF6FF', alignItems: 'center', justifyContent: 'center', marginRight: 12 }, info: { flex: 1 }, name: { color: '#102A43', fontSize: 16, fontWeight: '900' }, meta: { color: '#718096', fontSize: 12, marginTop: 2 },
  status: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5, marginLeft: 8 }, status_pending: { backgroundColor: '#FEF3C7' }, status_approved: { backgroundColor: '#DCFCE7' }, status_active: { backgroundColor: '#DCFCE7' }, status_rejected: { backgroundColor: '#FFE4E6' }, status_inactive: { backgroundColor: '#F1F5F9' }, statusText: { fontSize: 11, fontWeight: '900', textTransform: 'capitalize' }, statusText_pending: { color: '#B45309' }, statusText_approved: { color: '#16794A' }, statusText_active: { color: '#16794A' }, statusText_rejected: { color: '#BE123C' }, statusText_inactive: { color: '#64748B' },
  empty: { alignItems: 'center', paddingTop: 70 }, emptyText: { color: '#718096', textAlign: 'center', marginTop: 20 }, emptyTitle: { color: '#102A43', fontSize: 18, fontWeight: '900', marginTop: 8 }, error: { color: '#BE123C', backgroundColor: '#FFF1F2', borderRadius: 10, margin: 16, padding: 12 },
  filterButton: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#EEF6FF', alignItems: 'center', justifyContent: 'center' },
});
