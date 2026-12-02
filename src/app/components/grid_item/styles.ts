import { StyleSheet } from 'react-native';
import { APP_SHADOW, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    width: '100%',
    height: 220,
    alignItems: 'stretch',
    padding: 12,
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    ...APP_SHADOW,
    borderWidth: 1,
    borderColor: '#E5EDF7',
    gap: 8,
  },
  image: {
    width: '100%',
    height: 96,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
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
    color: '#102A43',
  },
  description: {
    height: 36,
    lineHeight: 16,
    fontSize: 12,
    color: '#718096',
  },
});
