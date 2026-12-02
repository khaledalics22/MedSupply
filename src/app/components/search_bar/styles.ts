import { StyleSheet } from 'react-native';
import { APP_ACCENT, APP_CONTROL_BORDER, APP_CONTROL_HEIGHT, APP_RADIUS_CONTROL, APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 10,
    paddingHorizontal: 16, 
    gap: 8,
  },
  searchContainer: {
    flex: 1,
    height: APP_CONTROL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: APP_SURFACE,
    borderRadius: APP_RADIUS_CONTROL,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: APP_CONTROL_BORDER,
  },
  icon: { marginRight: 8 },
  input: { flex: 1, color: '#102A43', fontSize: 14, padding: 0 },
  filterButton: {
    width: APP_CONTROL_HEIGHT,
    height: APP_CONTROL_HEIGHT,
    borderRadius: APP_RADIUS_CONTROL,
    backgroundColor: APP_ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
