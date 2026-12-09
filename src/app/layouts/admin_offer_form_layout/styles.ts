import { StyleSheet } from 'react-native';
import { APP_BACKGROUND, APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: APP_BACKGROUND },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  headerSpace: { width: 40 }, loading: { color: '#718096', marginTop: 24, textAlign: 'center' },
  form: { padding: 16, paddingBottom: 32 }, field: { marginBottom: 13 },
  label: { color: '#334E68', fontWeight: '800', marginBottom: 7 },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', color: '#102A43', paddingHorizontal: 14, paddingVertical: 12 },
  error: { color: '#C2410C', backgroundColor: '#FFF7ED', borderRadius: 10, padding: 12, marginBottom: 12 },
  optionList: { marginBottom: 14, maxHeight: 94 },
  option: { width: 170, minHeight: 70, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', justifyContent: 'center', paddingHorizontal: 12 },
  optionActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, optionName: { color: '#102A43', fontWeight: '900' }, optionNameActive: { color: '#208AEF' }, optionMeta: { color: '#718096', fontSize: 11, marginTop: 4 },
  selectedBox: { borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', padding: 12, marginBottom: 14 },
  statusRow: { flexDirection: 'row', gap: 10, marginBottom: 18 }, statusOption: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, statusOptionActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, statusText: { color: '#64748B', fontWeight: '800' }, statusTextActive: { color: '#208AEF' },
  calculated: { borderRadius: 12, backgroundColor: '#EAF4FF', padding: 12, marginBottom: 14 }, calculatedLabel: { color: '#64748B', fontWeight: '700' }, calculatedValue: { color: '#208AEF', fontSize: 18, fontWeight: '900', marginTop: 3 },
  saveButton: { height: 52, borderRadius: 13, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' }, saveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,.55)', justifyContent: 'center', padding: 20 }, modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20 }, modalTitle: { color: '#102A43', fontSize: 20, fontWeight: '900' }, modalText: { color: '#718096', marginTop: 8 }, modalActions: { flexDirection: 'row', gap: 10, marginTop: 18 }, cancelButton: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', alignItems: 'center', justifyContent: 'center' }, cancelText: { color: '#334E68', fontWeight: '800' }, confirmButton: { flex: 1, height: 48, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' }, confirmText: { color: '#FFFFFF', fontWeight: '900' },
});
