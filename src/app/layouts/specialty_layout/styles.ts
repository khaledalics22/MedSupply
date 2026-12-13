import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  gridContent: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 16 },
  gridRow: { justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  cardWrapper: { width: '49%' },
  card: { backgroundColor: APP_SURFACE, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#E5EDF7' },
  image: { width: '100%', height: 110, borderRadius: 10, marginBottom: 10, backgroundColor: '#EAF2FF' },
  imagePlaceholder: { width: '100%', height: 110, borderRadius: 10, marginBottom: 10, backgroundColor: '#EAF2FF', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, color: '#1E2A39', marginBottom: 4 },
  description: { fontSize: 12, color: '#667085' },
  retryButton: { alignSelf: 'center', backgroundColor: '#208AEF', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, marginBottom: 12 },
  retryText: { color: '#FFFFFF', fontWeight: '800' },
});
