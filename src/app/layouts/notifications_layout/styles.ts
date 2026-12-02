import { StyleSheet } from 'react-native';
import { APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: APP_SURFACE,
  },
  list: {
    padding: 16,
  },
  card: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5EDF7',
  },
  cardRead: {
    opacity: 0.72,
  },
  title: {
    color: '#1F2A37',
    fontSize: 16,
    
    marginBottom: 4,
  },
  message: {
    color: '#5D7285',
    fontSize: 13,
    lineHeight: 18,
  },
  meta: {
    marginTop: 8,
    color: '#208AEF',
    fontSize: 11,
    
  },
});
