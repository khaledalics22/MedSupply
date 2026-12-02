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
    paddingVertical: 12,
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#102A43',
    fontSize: 20,
    flex: 1,
    paddingHorizontal: 8,
  },
  content: {
    padding: 16,
  },
  image: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    marginBottom: 16,
  },
  typeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EAF4FF',
    color: '#208AEF',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 12,
    
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  description: {
    fontSize: 15,
    color: '#445',
    lineHeight: 22,
    marginBottom: 20,
  },
  detailsCard: {
    backgroundColor: APP_SURFACE,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 13,
    color: '#1E293B',
    
    flexShrink: 1,
    textAlign: 'right',
  },
});
