import { StyleSheet } from 'react-native';
import { APP_SHADOW, APP_SURFACE } from '../../styles/theme';

const styles = StyleSheet.create({
  container: {
    backgroundColor: APP_SURFACE,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5EDF7',
    ...APP_SHADOW,
    gap: 8,
  },
  image: {
    width: '100%',
    height: 118,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  name: {
    fontSize: 15,
    color: '#102A43',
    marginTop: 8,
    fontWeight: '800',
  },
  variantText: {
    fontSize: 11,
    color: '#718096',
    marginTop: 3,
  },
  description: {
    fontSize: 12,
    color: '#718096',
    marginTop: 4,
  },
  storeName: {
    fontSize: 12,
    color: '#208AEF',
    fontWeight: '600',
    marginTop: 4,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  price: {
    fontSize: 14,
    color: '#208AEF',
    fontWeight: '700',
  },
  originalPrice: {
    fontSize: 11,
    color: '#8A94A6',
    textDecorationLine: 'line-through',
  },
  discountBadge: {
    fontSize: 11,
    color: '#16A34A',
    backgroundColor: '#EAFBF1',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  quantityRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
  },
  quantityButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityButtonDisabled: {
    opacity: 0.45,
  },
  quantityButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  quantityValue: {
    minWidth: 24,
    textAlign: 'center',
    color: '#102A43',
    fontWeight: '700',
  },
  addButton: {
    backgroundColor: '#208AEF',
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  unavailableButton: {
    backgroundColor: '#EEF2F6',
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unavailableText: {
    color: '#718096',
    fontWeight: '700',
    fontSize: 12,
  },
  favoriteButton: {
    position: 'absolute',
    right: 8,
    top: 8,
    zIndex: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5EDF7',
    elevation: 2,
  },
});

export default styles;