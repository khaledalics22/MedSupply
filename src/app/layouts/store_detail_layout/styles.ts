import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_BORDER, APP_HEADER_BACKGROUND, APP_SURFACE } from '../../styles/theme';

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
    paddingBottom: 28,
  },
  imageWrap: {
    position: 'relative',
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 16,
  },
  image: {
    width: '100%',
    height: 200,
  },
  favoriteButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCard: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5EDF7',
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  storeName: {
    color: '#1E2A39',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  storeDescription: {
    color: '#526070',
    lineHeight: 20,
    marginBottom: 10,
  },
  detailText: {
    color: '#2B4760',
    fontWeight: '600',
    marginTop: 4,
  },
  tabs: {
    flexDirection: 'row',
    marginBottom: 12,
    gap: 8,
  },
  tab: {
    flex: 1,
    backgroundColor: APP_SURFACE,
    borderWidth: 1,
    borderColor: APP_BORDER,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#208AEF',
  },
  tabText: {
    color: '#208AEF',
    fontSize: 12,
  },
  tabTextActive: {
    color: '#fff',
  },
  listWrap: {
    gap: 12,
    paddingBottom: 12,
  },
  emptyState: {
    color: '#667085',
    textAlign: 'center',
    marginTop: 20,
  },
  orderCard: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5EDF7',
  },
  orderId: {
    color: '#1E2A39',
    marginBottom: 4,
  },
  orderMeta: {
    color: '#5F7285',
    marginTop: 2,
  },
  orderStatus: {
    color: '#208AEF',
    marginTop: 8,
    textTransform: 'capitalize',
  },
});
