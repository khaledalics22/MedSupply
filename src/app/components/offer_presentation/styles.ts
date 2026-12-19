import { StyleSheet } from 'react-native';

export default StyleSheet.create({
  names: { gap: 2 },
  englishName: { color: '#102A43', fontSize: 16, fontWeight: '900' },
  arabicName: { color: '#334E68', fontSize: 14, fontWeight: '800' },
  provider: { marginTop: 4 },
  providerName: { color: '#208AEF', fontSize: 12, fontWeight: '800' },
  providerType: { color: '#718096', fontSize: 12, marginTop: 2 },
  productMeta: { color: '#718096', fontSize: 12, marginTop: 4 },
  pricing: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  pharmacistPrice: { color: '#208AEF', fontSize: 16, fontWeight: '900' },
  consumerPrice: { color: '#94A3B8', fontSize: 12, textDecorationLine: 'line-through' },
  discount: { color: '#16794A', backgroundColor: '#DCFCE7', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3, fontSize: 11, fontWeight: '800' },
  stock: { color: '#64748B', fontSize: 12, marginTop: 5, fontWeight: '700' },
  field: { borderTopWidth: 1, borderTopColor: '#EEF3F8', paddingVertical: 9 },
  fieldLabel: { color: '#718096', fontSize: 12, fontWeight: '800' },
  fieldValue: { color: '#102A43', fontSize: 15, marginTop: 3, fontWeight: '700' },
});
