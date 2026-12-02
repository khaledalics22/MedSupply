import { StyleSheet } from 'react-native';
import { APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    width: '100%',
    height: 220,
    alignItems: 'stretch',
    padding: 12,
    backgroundColor: APP_SURFACE,
    borderRadius: 12,
    shadowRadius: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    gap: 8,
  },
  image: {
    width: '100%',
    height: 96,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  content: {
    height: 76,
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
  },
  title: {
    height: 36,
    lineHeight: 18,
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  description: {
    height: 36,
    lineHeight: 16,
    fontSize: 12,
    color: '#666',
  },
});
