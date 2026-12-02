import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: APP_BACKGROUND,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: APP_HEADER_BACKGROUND,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  title: {
    flex: 1,
    color: '#102A43',
    fontSize: 20,
    paddingHorizontal: 8,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  image: {
    width: '100%',
    height: 220,
    borderRadius: 18,
    backgroundColor: '#EAF3FF',
  },
  sectionTitle: {
    color: '#1E2A39',
    fontSize: 18,
  },
  card: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5EDF7',
  },
  label: {
    color: '#667085',
    fontSize: 12,
    marginTop: 8,
  },
  value: {
    color: '#1E2A39',
    fontSize: 14,
    fontWeight: '500',
    marginTop: 4,
  },
  offerCard: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5EDF7',
    gap: 8,
  },
  storeName: {
    color: '#208AEF',
    fontSize: 16,
  },
  offerPrice: {
    color: '#1E2A39',
    fontWeight: '800',
    fontSize: 18,
  },
  offerOldPrice: {
    color: '#8A94A6',
    fontSize: 12,
    textDecorationLine: 'line-through',
  },
  offerDiscount: {
    color: '#16A34A',
    fontSize: 12,
  },
  emptyText: {
    color: '#667085',
    fontSize: 14,
    fontWeight: '600',
  },
});
