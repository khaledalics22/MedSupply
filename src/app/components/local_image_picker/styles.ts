import { StyleSheet } from 'react-native';

export default StyleSheet.create({
  field: { marginBottom: 13 },
  label: { color: '#334E68', fontWeight: '800', marginBottom: 7 },
  preview: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#EAF0F7', marginBottom: 8 },
  actions: { flexDirection: 'row', gap: 8 },
  pickButton: { flex: 1, minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: '#BFDFFF', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pickText: { color: '#208AEF', fontWeight: '800' },
  removeButton: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: '#FECDD3', backgroundColor: '#FFF1F2', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  removeText: { color: '#BE123C', fontWeight: '800' },
  error: { color: '#C2410C', marginTop: 7 },
});
