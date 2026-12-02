import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    backgroundColor: APP_BACKGROUND,
  },
  header: {
    backgroundColor: APP_BACKGROUND,
    paddingHorizontal: 16,
    paddingBottom: 0,
    flexShrink: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  appName: {
    fontSize: 22,
    
    color: '#fff',
  },
  languageButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  languageButtonText: {
    color: '#fff',
    fontSize: 11,
    
  },
  notification: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
  },
  searchInput: {
    flex: 1,
    color: '#0000',
    padding: 0,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginHorizontal: 16,
    marginVertical: 8,
  },
  grid: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 12,
  },
  row: {
    gap: 12,
    marginBottom: 0,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#208AEF',
    borderRadius: 12,
    padding: 16,
    gap: 16,
    marginBottom: 16,
  },
  bannerLeft: {
    alignItems: 'center',
    gap: 8,
  },
  bannerImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: APP_SURFACE,
  },
  bannerButton: {
    backgroundColor: APP_SURFACE,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bannerButtonText: {
    color: '#208AEF',
    fontWeight: '600',
    fontSize: 12,
  },
  bannerDescription: {
    flex: 1,
    color: '#fff',
    fontSize: 14,
  },
  mainBackground: {
    backgroundColor: APP_BACKGROUND,
  },
  promoCard: { backgroundColor: APP_SURFACE },
  gridCard: { backgroundColor: APP_SURFACE },
});
