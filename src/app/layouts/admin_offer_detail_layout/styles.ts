import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  headerSpace: { width: 40 },
  contentLoading: { alignItems: 'center', paddingTop: 24 },
  content: { padding: 16, paddingBottom: 32 },
  image: { width: '100%', height: 220, borderRadius: 16, marginBottom: 12 },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5EDF7', padding: 14, marginBottom: 12 },
  sectionTitle: { color: '#102A43', fontSize: 17, fontWeight: '900', marginBottom: 6 },
  field: { borderTopWidth: 1, borderTopColor: '#EEF3F8', paddingVertical: 9 },
  fieldLabel: { color: '#718096', fontSize: 12, fontWeight: '800' },
  fieldValue: { color: '#102A43', fontSize: 15, marginTop: 3, fontWeight: '700' },
  providerButton: { height: 48, borderRadius: 12, backgroundColor: '#EAF4FF', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  providerButtonText: { color: '#208AEF', fontWeight: '900' },
  empty: { alignItems: 'center', padding: 24 },
  emptyText: { color: '#718096' },
});
