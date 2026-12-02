import { StyleSheet } from 'react-native';
import { APP_SURFACE } from '../../styles/theme';

export default StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5EDF7',
    backgroundColor: APP_SURFACE,
  },
  row: {
    flexDirection: 'row',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    gap: 2,
  },
  label: {
    fontSize: 12,
  },
});
