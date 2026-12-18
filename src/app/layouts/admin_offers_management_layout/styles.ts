import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  headerSpace: { width: 40 },
  message: { color: '#718096', marginTop: 24, paddingHorizontal: 16 },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5EDF7', padding: 12, marginBottom: 9 },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#EEF6FF', alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, marginHorizontal: 10 },
  productName: { color: '#102A43', fontSize: 16, fontWeight: '900' },
  meta: { color: '#718096', fontSize: 12, marginTop: 4 },
  prices: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  consumer: { color: '#94A3B8', fontSize: 12, textDecorationLine: 'line-through' },
  pharmacist: { color: '#208AEF', fontSize: 15, fontWeight: '900' },
  discount: { color: '#16794A', backgroundColor: '#DCFCE7', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3, fontSize: 11, fontWeight: '800' },
  emptyState: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 16 },
  emptyText: { color: '#718096', marginTop: 8 },
  retryButton: { marginTop: 12, borderRadius: 10, backgroundColor: '#EAF4FF', paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: '#208AEF', fontWeight: '900' },
  providerName: { color: '#208AEF', fontSize: 12, marginTop: 4, fontWeight: '800' },
  addButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  importButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EAF4FF', alignItems: 'center', justifyContent: 'center' },
  offerImage: { width: 64, height: 64, borderRadius: 12 },
});
