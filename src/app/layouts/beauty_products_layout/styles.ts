import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  listContent: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 16, gap: 12 },
  cardWrapper: { width: '100%', marginBottom: 12 },
  emptyState: { textAlign: 'center', color: '#667085', paddingVertical: 24 },
});
