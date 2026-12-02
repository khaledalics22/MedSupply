import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { flexDirection: 'row', alignItems: 'center', backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, paddingVertical: 14 },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  title: { color: '#102A43', fontSize: 20, flex: 1, paddingHorizontal: 8 },
  content: {
    padding: 16,
    paddingBottom: 28,
  },
  image: {
    width: '100%',
    height: 200,
    borderRadius: 18,
    marginBottom: 16,
  },
  infoCard: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5EDF7',
    marginBottom: 20,
  },
  name: {
    color: '#1E2A39',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  description: {
    color: '#56677A',
    lineHeight: 20,
    marginBottom: 10,
  },
  detail: {
    color: '#2B4760',
    fontWeight: '600',
    marginTop: 4,
  },
  sectionTitle: {
    color: '#1E2A39',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  listWrap: {
    gap: 12,
  },
  emptyState: {
    textAlign: 'center',
    color: '#667085',
    paddingVertical: 20,
  },
});
