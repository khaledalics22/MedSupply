import { StyleSheet } from 'react-native';

export default StyleSheet.create({
  section: { marginTop: 8, marginBottom: 16, borderTopWidth: 1, borderTopColor: '#D9E3EF', paddingTop: 16 },
  sectionTitle: { color: '#102A43', fontSize: 18, fontWeight: '900', marginBottom: 12 },
  label: { color: '#334E68', fontWeight: '800', marginBottom: 7 },
  select: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { flex: 1, color: '#102A43' },
  disabled: { opacity: 0.55 },
  locationLoading: { color: '#64748B', marginBottom: 8 },
  error: { color: '#C2410C', backgroundColor: '#FFF7ED', borderRadius: 10, padding: 12, marginBottom: 12 },
  addButton: { height: 48, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7, marginTop: 2, marginBottom: 12 },
  addButtonText: { color: '#FFFFFF', fontWeight: '900' },
  empty: { color: '#64748B', backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#D9E3EF', padding: 12 },
  entry: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', marginBottom: 8, paddingLeft: 12, paddingRight: 52, paddingVertical: 10, justifyContent: 'center' },
  entryText: { color: '#334E68', fontWeight: '800' },
  removeButton: { position: 'absolute', right: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFF7ED', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,.55)', justifyContent: 'center', padding: 20 },
  modalCard: { maxHeight: '70%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16 },
  modalTitle: { color: '#102A43', fontSize: 18, fontWeight: '900', marginBottom: 10 },
  option: { minHeight: 50, borderBottomWidth: 1, borderBottomColor: '#EDF2F7', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  optionText: { flex: 1, color: '#334E68', fontWeight: '800' },
});
