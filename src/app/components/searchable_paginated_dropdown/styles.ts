import { StyleSheet } from 'react-native';

export default StyleSheet.create({
  closedSelector: { minHeight: 58, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  disabledSelector: { backgroundColor: '#F1F5F9' },
  closedText: { flex: 1 },
  selectedTitle: { color: '#102A43', fontSize: 15, fontWeight: '900' },
  selectedDetails: { color: '#718096', fontSize: 12, marginTop: 3 },
  placeholder: { color: '#94A3B8', fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,.55)', justifyContent: 'flex-end' },
  dropdownCard: { height: '72%', maxHeight: 620, backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  dropdownHeader: { height: 48, flexDirection: 'row', alignItems: 'center' },
  dropdownTitle: { flex: 1, color: '#102A43', fontSize: 17, fontWeight: '900' },
  closeButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  searchBox: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#D9E3EF', backgroundColor: '#FFFFFF', alignItems: 'center', paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { flex: 1, height: '100%', color: '#102A43', paddingHorizontal: 8 },
  list: { paddingBottom: 10 }, emptyList: { flexGrow: 1 },
  centerState: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center', padding: 16 },
  centerText: { color: '#718096', marginTop: 8, textAlign: 'center' },
  errorText: { color: '#BE123C', marginTop: 8, textAlign: 'center' },
  retryButton: { marginTop: 10, height: 40, borderRadius: 10, backgroundColor: '#EAF4FF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }, retryText: { color: '#208AEF', fontWeight: '900' },
  option: { minHeight: 68, borderRadius: 12, borderWidth: 1, borderColor: '#E5EDF7', backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 9, marginBottom: 8, flexDirection: 'row', alignItems: 'center' },
  optionActive: { borderColor: '#208AEF', backgroundColor: '#EEF6FF' }, optionText: { flex: 1 }, optionTitle: { color: '#102A43', fontSize: 14, fontWeight: '900' }, optionTitleActive: { color: '#208AEF' }, optionDetails: { color: '#718096', fontSize: 12, marginTop: 3 },
});
