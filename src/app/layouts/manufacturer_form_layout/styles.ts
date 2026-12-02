import { StyleSheet } from 'react-native';
import { APP_HEADER_BACKGROUND } from '../../styles/theme';

export default StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F8FF' },
  header: { height: 72, backgroundColor: APP_HEADER_BACKGROUND, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#102A43', fontSize: 20, fontWeight: '900', textAlign: 'center', paddingHorizontal: 8 }, space: { width: 40 },
  form: { padding: 16, paddingBottom: 32 }, field: { marginBottom: 13 }, label: { color: '#334E68', fontWeight: '800', marginBottom: 7 }, input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', color: '#102A43', paddingHorizontal: 14, paddingVertical: 12 }, textArea: { minHeight: 82, textAlignVertical: 'top' }, error: { color: '#C2410C', backgroundColor: '#FFF7ED', borderRadius: 10, padding: 12, marginBottom: 12 },
  statusRow: { flexDirection: 'row', gap: 10, marginBottom: 18 }, statusOption: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, statusOptionActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, statusText: { color: '#64748B', fontWeight: '800' }, statusTextActive: { color: '#208AEF' },
  saveButton: { height: 52, borderRadius: 13, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' }, saveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,.55)', justifyContent: 'center', padding: 20 }, modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20 }, modalTitle: { color: '#102A43', fontSize: 20, fontWeight: '900' }, modalText: { color: '#718096', marginTop: 8, marginBottom: 18, lineHeight: 20 }, modalActions: { flexDirection: 'row', gap: 10 }, cancelButton: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', alignItems: 'center', justifyContent: 'center' }, cancelText: { color: '#334E68', fontWeight: '800' }, confirmButton: { flex: 1, height: 48, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' }, confirmText: { color: '#FFFFFF', fontWeight: '900' },
});
