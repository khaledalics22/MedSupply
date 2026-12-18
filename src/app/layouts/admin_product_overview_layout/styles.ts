import { StyleSheet } from 'react-native';
import { APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F8FF' },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center', paddingHorizontal: 8 }, headerSpace: { width: 40 },
  searchRow: { marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchContainer: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', alignItems: 'center', paddingHorizontal: 12 },
  searchInput: { flex: 1, height: '100%', paddingHorizontal: 8, color: '#102A43' },
  filterButton: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#EEF6FF', alignItems: 'center', justifyContent: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 16, marginBottom: 7 }, filter: { borderRadius: 10, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', paddingHorizontal: 9, paddingVertical: 7 }, sortFilter: { borderRadius: 10, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 6 }, filterActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, filterText: { color: '#64748B', fontSize: 11, textTransform: 'capitalize', fontWeight: '800' }, filterTextActive: { color: '#208AEF' },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 16, marginBottom: 8 }, categoryFilter: { borderRadius: 10, borderWidth: 1, borderColor: '#D9EAFB', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 6 }, categoryFilterActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, categoryText: { color: '#64748B', fontSize: 11, fontWeight: '700' }, categoryTextActive: { color: '#208AEF' },
  clearButton: { alignSelf: 'flex-end', marginHorizontal: 16, marginBottom: 8, borderRadius: 10, backgroundColor: '#EAF4FF', paddingHorizontal: 10, paddingVertical: 7 }, clearText: { color: '#208AEF', fontSize: 12, fontWeight: '800' },
  list: { paddingHorizontal: 16, paddingBottom: 24 }, card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5EDF7', padding: 12, marginBottom: 9, flexDirection: 'row' }, icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#EEF6FF', alignItems: 'center', justifyContent: 'center' }, info: { flex: 1, marginLeft: 10 }, productName: { color: '#102A43', fontSize: 16, fontWeight: '900' }, meta: { color: '#718096', fontSize: 12, marginTop: 3 }, provider: { color: '#208AEF', fontSize: 12, marginTop: 4, fontWeight: '800' }, prices: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 }, consumer: { color: '#94A3B8', fontSize: 12, textDecorationLine: 'line-through' }, pharmacist: { color: '#208AEF', fontSize: 15, fontWeight: '900' }, discount: { color: '#16794A', backgroundColor: '#DCFCE7', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3, fontSize: 11, fontWeight: '800' },
  empty: { alignItems: 'center', paddingTop: 60 }, emptyTitle: { color: '#102A43', fontSize: 18, fontWeight: '900', marginTop: 8 }, emptyText: { color: '#718096', marginTop: 4 },
  contentLoading: { alignItems: 'center', paddingVertical: 12 },
  productImage: { width: 84, height: 84, borderRadius: 12 },
  fieldLabel: { color: '#718096', fontSize: 11, fontWeight: '800', marginTop: 5 },
});
