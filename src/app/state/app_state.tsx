import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState as RNAppState } from 'react-native';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { defaultLanguage, t, type LanguageCode } from '../i18n';
import { iocContainer } from '../models/ioc_container';
import type { CartItem, CheckoutValidationIssue, Order, OrderLineSnapshot } from '../models/data_types';
import { useAuthState } from './auth_state';
import { invalidateLayoutCache, invalidateLayoutCachePrefix, revalidateActiveLayout } from './layout_cache';

export type NotificationItem = { id: string; title: string; message: string; read: boolean; createdAt: string };

type AppStateContextValue = {
  language: LanguageCode;
  setLanguage: (language: LanguageCode) => void;
  cart: CartItem[];
  addToCart: (providerId: string, productId: string, quantity?: number) => Promise<void>;
  updateQuantity: (providerId: string, productId: string, quantity: number) => Promise<void>;
  removeFromCart: (providerId: string, productId: string) => void;
  refreshCartPricing: () => Promise<CheckoutValidationIssue[]>;
  cartTotal: number;
  cartCount: number;
  notifications: NotificationItem[];
  unreadNotifications: number;
  markNotificationRead: (id: string) => void;
  orders: Order[];
  ordersLoading: boolean;
  ordersError: string;
  refreshOrders: () => Promise<void>;
  createOrder: () => Promise<{ success: boolean; issues: CheckoutValidationIssue[]; orderId?: string }>;
  favoriteStores: string[];
  toggleFavoriteStore: (storeId: string) => void;
  approveOrder: (orderId: string) => Promise<{ success: boolean; errors: string[]; refreshError?: string }>;
  rejectOrder: (orderId: string, reason: string) => Promise<{ success: boolean; errors: string[]; refreshError?: string }>;
  completeOrder: (orderId: string) => Promise<{ success: boolean; errors: string[]; refreshError?: string }>;
  cancelOrder: (orderId: string) => Promise<{ success: boolean; errors: string[] }>;
  reorderOrder: (orderId: string) => Promise<{
    added: Array<{ productName: string; quantity: number }>;
    limited: Array<{ productName: string; requested: number; added: number; available: number | null }>;
    skipped: Array<{ productName: string; reason: string }>;
  }>;
  favoriteProducts: string[];
  toggleFavoriteProduct: (productId: string) => void;
  isFavoriteProduct: (productId: string) => boolean;
  cartMutating: boolean;
  activeLayout: string;
  setActiveLayout: (layout: string) => void;
};

const AppStateContext = createContext<AppStateContextValue | undefined>(undefined);

const initialNotifications: NotificationItem[] = [
  { id: 'n-1', title: 'Flash Sale', message: 'Save up to 30% on selected medicines today.', read: false, createdAt: '2h ago' },
  { id: 'n-2', title: 'Order update', message: 'Your delivery from CityCare Pharmacy is on the way.', read: true, createdAt: '1d ago' },
  { id: 'n-3', title: 'New offer', message: 'Wellness Hub added a discount on vitamins.', read: false, createdAt: '2d ago' },
];

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { user } = useAuthState();
  const [language, setLanguageState] = useState<LanguageCode>(defaultLanguage);
  const [cart, setCart] = useState<CartItem[]>([]);
  const cartRef = useRef<CartItem[]>([]);
  const cartMutationQueue = useRef(Promise.resolve());
  const cartMutationPending = useRef(0);
  const [cartMutating, setCartMutating] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>(initialNotifications);
  const [favoriteStores, setFavoriteStores] = useState<string[]>(['store-1']);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [favoriteProducts, setFavoriteProducts] = useState<string[]>([]);
  const [activeLayout, setActiveLayout] = useState('dashboard');

  const orderRequestKeyRef = useRef<string | null>(null);
  const orderRequestFingerprintRef = useRef<string | null>(null);

  const enqueueCartMutation = <T,>(operation: () => Promise<T> | T): Promise<T> => {
    cartMutationPending.current += 1;
    setCartMutating(true);
    const result = cartMutationQueue.current.then(operation, operation);
    cartMutationQueue.current = result.then(() => undefined, () => undefined);
    return result.finally(() => {
      cartMutationPending.current -= 1;
      if (cartMutationPending.current === 0) setCartMutating(false);
    });
  };

  const commitCart = (next: CartItem[]) => {
    cartRef.current = next;
    setCart(next);
  };

  const addToCart = (providerId: string, productId: string, quantity = 1) => enqueueCartMutation(async () => {
    if (!providerId || !productId) throw new Error('Provider and product identity are required');
    const database = iocContainer.getDatabase();
    const product = await iocContainer.getSupabaseProviders().getOfferByProviderProduct(providerId, productId);
    if (!product || !product.isAvailable || (product.stockQuantity !== null && quantity > product.stockQuantity)) {
      throw new Error('Requested product is unavailable');
    }

    const provider = product.sellerType === 'store'
      ? await database.getStoreByIdAsync(providerId)
      : await database.getFactoryByIdAsync(providerId);
    if (!provider || provider.status !== 'active') throw new Error('The product provider is currently inactive');

    const previous = cartRef.current;
    const existing = previous.find((item) => item.sellerId === providerId && item.productId === productId);
    if (existing) {
      if (product.stockQuantity !== null && existing.quantity + quantity > product.stockQuantity) throw new Error('Requested quantity exceeds available stock');
      commitCart(previous.map((item) => item.sellerId === providerId && item.productId === productId
        ? { ...item, quantity: item.quantity + quantity }
        : item));
      return;
    }

    const item: CartItem = {
      id: `cart-${providerId}-${productId}-${Date.now()}`,
      sellerType: product.sellerType,
      sellerId: providerId,
      sellerName: provider.name,
      productId,
      quantity,
      unitPrice: product.pharmacyPriceAfterDiscount,
      discountPercentage: product.discountPercentage,
      productName: product.name,
      packageSize: product.packageSize,
      variant: product.variant,
      dosage: product.dosage,
      product,
      store: product.sellerType === 'store' ? provider as import('../models/data_types').Store : undefined,
      manufacturer: product.sellerType === 'manufacturer' ? provider as import('../models/data_types').Factory : undefined,
      consumerPrice: product.consumerPrice,
      pharmacyPriceAtPurchase: product.pharmacyPriceAfterDiscount,
    };
    commitCart([...previous, item]);
  });

  const updateQuantity = (providerId: string, productId: string, quantity: number) => enqueueCartMutation(async () => {
    if (!providerId || !productId) return;
    if (quantity < 0) return;
    if (quantity === 0) {
      commitCart(cartRef.current.filter((item) => !(item.sellerId === providerId && item.productId === productId)));
      return;
    }

    const database = iocContainer.getDatabase();
    const product = await iocContainer.getSupabaseProviders().getOfferByProviderProduct(providerId, productId);
    if (!product || !product.isAvailable || (product.stockQuantity !== null && quantity > product.stockQuantity)) throw new Error('Requested quantity exceeds available stock');

    const provider = product.sellerType === 'store'
      ? await database.getStoreByIdAsync(providerId)
      : await database.getFactoryByIdAsync(providerId);
    if (!provider || provider.status !== 'active') throw new Error('The product provider is currently inactive');

    commitCart(cartRef.current.map((item) => item.sellerId === providerId && item.productId === productId
      ? { ...item, quantity, unitPrice: product.pharmacyPriceAfterDiscount, discountPercentage: product.discountPercentage, consumerPrice: product.consumerPrice, pharmacyPriceAtPurchase: product.pharmacyPriceAfterDiscount, product }
      : item));
  });

  const removeFromCart = (providerId: string, productId: string) => enqueueCartMutation(() => {
    commitCart(cartRef.current.filter((item) => !(item.sellerId === providerId && item.productId === productId)));
  });

  const refreshCartPricing = (): Promise<CheckoutValidationIssue[]> => enqueueCartMutation(async () => {
    const database = iocContainer.getDatabase();
    const issues: CheckoutValidationIssue[] = [];

    const refreshed = await Promise.all(cartRef.current.map(async (item) => {
      const product = await iocContainer.getSupabaseProviders().getOfferByProviderProduct(item.sellerId, item.productId);
      if (!product) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: 0, requestedQuantity: item.quantity, reason: 'unavailable' });
        return item;
      }

      const provider = product.sellerType === 'store'
        ? await database.getStoreByIdAsync(product.sellerId)
        : await database.getFactoryByIdAsync(product.sellerId);
      if (!provider || provider.status !== 'active') {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'inactive-provider' });
        return item;
      }
      if (!product.isAvailable || (product.stockQuantity !== null && product.stockQuantity <= 0)) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'inactive-product' });
      }
      if (product.stockQuantity !== null && product.stockQuantity < item.quantity) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'insufficient-stock' });
      }
      if (item.consumerPrice !== undefined && item.consumerPrice !== product.consumerPrice) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'price-change', oldConsumerPrice: item.consumerPrice, currentConsumerPrice: product.consumerPrice, oldPharmacistPrice: item.unitPrice, currentPharmacistPrice: product.pharmacyPriceAfterDiscount });
      }
      if (item.discountPercentage !== product.discountPercentage) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'discount-change', oldDiscount: item.discountPercentage, currentDiscount: product.discountPercentage, oldPharmacistPrice: item.unitPrice, currentPharmacistPrice: product.pharmacyPriceAfterDiscount });
      }

      return {
        ...item,
        unitPrice: product.pharmacyPriceAfterDiscount,
        discountPercentage: product.discountPercentage,
        consumerPrice: product.consumerPrice,
        pharmacyPriceAtPurchase: product.pharmacyPriceAfterDiscount,
        productName: product.name,
        dosage: product.dosage,
        product,
      };
    }));

    commitCart(refreshed);
    return issues;
  });

  const createOrder = (): Promise<{
    success: boolean;
    issues: CheckoutValidationIssue[];
    orderId?: string;
  }> => enqueueCartMutation(async () => {
    if (cartRef.current.length === 0) return { success: false, issues: [] };

    try {
      const creationItems = cartRef.current.map((item) => {
        if (!item.sellerId || !item.productId) throw new Error('Cart item is missing provider or product identity.');
        return { providerId: item.sellerId, productId: item.productId, quantity: item.quantity };
      });

      const fingerprint = [...creationItems]
        .sort((left, right) => left.providerId.localeCompare(right.providerId) || left.productId.localeCompare(right.productId))
        .map((item) => `${item.providerId}:${item.productId}:${item.quantity}`)
        .join('|');

      if (!orderRequestKeyRef.current || orderRequestFingerprintRef.current !== fingerprint) {
        orderRequestKeyRef.current = generateRequestKey();
        orderRequestFingerprintRef.current = fingerprint;
      }

      const requestKey = orderRequestKeyRef.current;
      if (!requestKey) throw new Error('Unable to generate order request key.');

      const result = await iocContainer.getDatabase().createOrderAsync(creationItems, requestKey);

      const order: Order = {
        id: result.orderId,
        requestKey: result.requestKey,
        notes: result.notes,
        customerName: user?.fullName,
        pharmacistId: user?.id,
        items: cartRef.current.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          dosage: item.dosage,
          packageSize: item.packageSize,
          variant: item.variant,
          sellerId: item.sellerId,
          sellerName: item.sellerName,
          sellerType: item.sellerType,
          unitPrice: item.unitPrice,
          discountPercentage: item.discountPercentage,
          quantity: item.quantity,
          lineTotal: item.unitPrice * item.quantity,
          consumerPrice: item.consumerPrice,
          pharmacyPriceAfterDiscount: item.unitPrice,
        })),
        totalItems: result.totalQuantity,
        totalDiscount: result.discountAmount,
        totalPrice: result.totalAmount,
        subtotalAmount: result.subtotalAmount,
        lineCount: result.lineCount,
        status: result.status,
        createdAt: result.createdAt ?? new Date().toISOString(),
        approvedAt: undefined,
        confirmedAt: undefined,
        rejectedAt: undefined,
        completedAt: undefined,
        cancelledAt: undefined,
      };

      setOrders((previous) => [order, ...previous]);
      if (user?.id && user.role === 'pharmacist') {
        void iocContainer.getDatabase().getOwnOrdersAsync(user.id).then((persisted) => setOrders(persisted)).catch(() => undefined);
      }
      commitCart([]);
      orderRequestKeyRef.current = null;
      orderRequestFingerprintRef.current = null;
      return { success: true, issues: [], orderId: result.orderId };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Unable to create order.';
      console.error('[AppState] Unable to create order', { message, caught });
      return {
        success: false,
        issues: [{
          productId: '',
          productName: t('unableCreateOrder', language),
          currentStock: 0,
          requestedQuantity: cartRef.current.reduce((sum, item) => sum + item.quantity, 0),
          reason: 'unavailable',
          message: t('unableCreateOrder', language),
        }],
      };
    }
  });

  const markNotificationRead = (id: string) => {
    setNotifications((previous) => previous.map((notification) => notification.id === id ? { ...notification, read: true } : notification));
  };

  const toggleFavoriteStore = (storeId: string) => {
    setFavoriteStores((previous) => previous.includes(storeId) ? previous.filter((id) => id !== storeId) : [...previous, storeId]);
  };

  const toggleFavoriteProduct = (productId: string) => {
    if (!user?.id) return;
    setFavoriteProducts((previous) => {
      const next = previous.includes(productId)
        ? previous.filter((id) => id !== productId)
        : [...previous, productId];
      void AsyncStorage.setItem(`medsupply.favorites.products.${user.id}`, JSON.stringify(next));
      return next;
    });
  };

  const approveOrder = async (orderId: string): Promise<{ success: boolean; errors: string[]; refreshError?: string }> => {
    const existing = orders.find((item) => item.id === orderId);
    if (existing && existing.status !== 'pending') {
      return { success: false, errors: [`Only pending orders can be confirmed (current status: ${existing.status})`] };
    }
    if (!existing) {
      try {
        const persisted = await iocContainer.getDatabase().getOrderByIdAsync(orderId);
        if (!persisted) return { success: false, errors: ['Unable to verify the current order status.'] };
        if (persisted.status !== 'pending') {
          return { success: false, errors: [`Only pending orders can be confirmed (current status: ${persisted.status})`] };
        }
      } catch (caught) {
        return { success: false, errors: [caught instanceof Error ? caught.message : 'Unable to verify the current order status.'] };
      }
    }
    try {
      const result = await iocContainer.getDatabase().approveOrderAsync(orderId);
      const persistedTimestamp = result.confirmedAt;
      setOrders((previous) => previous.map((item) => item.id === result.orderId
        ? { ...item, status: 'confirmed', ...(persistedTimestamp ? { confirmedAt: persistedTimestamp } : {}) }
        : item));
      try {
        if (user?.id && user.role === 'pharmacist') {
          const persisted = await iocContainer.getDatabase().getOwnOrdersAsync(user.id);
          setOrders(persisted);
        } else if (user?.role === 'admin') {
          invalidateLayoutCachePrefix('admin:orders:', `${user.role}:${user.id}`);
          invalidateLayoutCachePrefix('admin:dashboard:', `${user.role}:${user.id}`);
        }
      } catch {
        // Mutation succeeded; the affected layout will refresh when opened.
      }
      return { success: true, errors: [] };
    } catch (caught) {
      return { success: false, errors: [caught instanceof Error ? caught.message : 'Unable to approve order.'] };
    }
  };

  const rejectOrder = async (orderId: string, reason: string): Promise<{ success: boolean; errors: string[]; refreshError?: string }> => {
    try {
      const trimmedReason = reason.trim();
      if (!trimmedReason) return { success: false, errors: ['A rejection reason is required'] };
      if (trimmedReason.length > 2000) return { success: false, errors: ['The rejection reason is too long'] };
      const result = await iocContainer.getDatabase().rejectOrderAsync(orderId, trimmedReason);
      const persistedReason = result.rejectionReason ?? trimmedReason;
      setOrders((previous) => previous.map((item) => item.id === result.orderId
        ? { ...item, status: 'rejected', rejectionReason: persistedReason, rejectedAt: new Date().toISOString() }
        : item));
      if (user?.id && user.role === 'pharmacist') {
        const persisted = await iocContainer.getDatabase().getOwnOrdersAsync(user.id);
        setOrders(persisted);
      } else if (user?.role === 'admin') {
        invalidateLayoutCachePrefix('admin:orders:', `${user.role}:${user.id}`);
        invalidateLayoutCachePrefix('admin:dashboard:', `${user.role}:${user.id}`);
      }
      return { success: true, errors: [] };
    } catch (caught) {
      return { success: false, errors: [caught instanceof Error ? caught.message : 'Unable to reject order.'] };
    }
  };

  const completeOrder = async (orderId: string): Promise<{ success: boolean; errors: string[]; refreshError?: string }> => {
    const existing = orders.find((item) => item.id === orderId);
    if (existing && existing.status !== 'confirmed') {
      return { success: false, errors: [`Only confirmed orders can be completed (current status: ${existing.status})`] };
    }
    if (!existing) {
      try {
        const persisted = await iocContainer.getDatabase().getOrderByIdAsync(orderId);
        if (!persisted) return { success: false, errors: ['Unable to verify the current order status.'] };
        if (persisted.status !== 'confirmed') {
          return { success: false, errors: [`Only confirmed orders can be completed (current status: ${persisted.status})`] };
        }
      } catch (caught) {
        return { success: false, errors: [caught instanceof Error ? caught.message : 'Unable to verify the current order status.'] };
      }
    }
    try {
      const result = await iocContainer.getDatabase().completeOrderAsync(orderId);
      let refreshError: string | undefined;
      const persistedTimestamp = result.completedAt;
      setOrders((previous) => previous.map((item) => item.id === result.orderId
        ? { ...item, status: 'completed', ...(persistedTimestamp ? { completedAt: persistedTimestamp } : {}) }
        : item));
      try {
        if (user?.id && user.role === 'pharmacist') {
          const persisted = await iocContainer.getDatabase().getOwnOrdersAsync(user.id);
          setOrders(persisted);
        } else if (user?.role === 'admin') {
          const persisted = await iocContainer.getDatabase().getAllOrdersAsync();
          setOrders(persisted);
        }
      } catch (caught) {
        refreshError = caught instanceof Error ? caught.message : 'Unable to refresh the order list.';
      }
      return { success: true, errors: [], ...(refreshError ? { refreshError } : {}) };
    } catch (caught) {
      return { success: false, errors: [caught instanceof Error ? caught.message : 'Unable to complete order.'] };
    }
  };

  const cancelOrder = async (orderId: string): Promise<{ success: boolean; errors: string[] }> => {
    try {
      const result = await iocContainer.getDatabase().cancelOrderAsync(orderId);
      if (user?.id && user.role === 'pharmacist') {
        const persisted = await iocContainer.getDatabase().getOwnOrdersAsync(user.id);
        setOrders(persisted);
      } else {
        setOrders((previous) => previous.map((item) => item.id === result.orderId
          ? { ...item, status: 'cancelled', cancelledAt: new Date().toISOString() }
          : item));
      }
      setOrdersError('');
      return { success: true, errors: [] };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Unable to cancel order.';
      return { success: false, errors: [message] };
    }
  };

  const reorderOrder = (orderId: string): Promise<{
    added: Array<{ productName: string; quantity: number }>;
    limited: Array<{ productName: string; requested: number; added: number; available: number | null }>;
    skipped: Array<{ productName: string; reason: string }>;
  }> => enqueueCartMutation(async () => {
    const order = orders.find((item) => item.id === orderId);
    const report = { added: [] as Array<{ productName: string; quantity: number }>, limited: [] as Array<{ productName: string; requested: number; added: number; available: number | null }>, skipped: [] as Array<{ productName: string; reason: string }> };
    if (!order || order.pharmacistId !== user?.id) {
      report.skipped.push({ productName: 'Order', reason: 'Order not found or access is not permitted' });
      return Promise.resolve(report);
    }

    const database = iocContainer.getDatabase();
    let next = cartRef.current.map((item) => ({ ...item }));

    const promises = order.items.map(async (line) => {
      const product = await iocContainer.getSupabaseProviders().getOfferByProviderProduct(line.sellerId, line.productId);
      if (!product) { report.skipped.push({ productName: line.productName, reason: 'Product no longer exists' }); return; }
      if (!product.isAvailable || (product.stockQuantity !== null && product.stockQuantity <= 0)) { report.skipped.push({ productName: line.productName, reason: 'Product is inactive or out of stock' }); return; }

      const provider = product.sellerType === 'store'
        ? await database.getStoreByIdAsync(product.sellerId)
        : await database.getFactoryByIdAsync(product.sellerId);
      if (!provider || provider.status !== 'active') { report.skipped.push({ productName: line.productName, reason: product.sellerType === 'store' ? 'Store is inactive' : 'Manufacturer is inactive' }); return; }

      const existing = next.find((item) => item.sellerId === line.sellerId && item.productId === product.id);
      const existingQuantity = existing?.quantity ?? 0;
      const quantityToAdd = product.stockQuantity === null
        ? line.quantity
        : Math.max(0, Math.min(line.quantity, product.stockQuantity - existingQuantity));

      if (quantityToAdd <= 0) { report.limited.push({ productName: line.productName, requested: line.quantity, added: 0, available: product.stockQuantity }); return; }

      if (existing) next = next.map((item) => item.sellerId === line.sellerId && item.productId === product.id
        ? { ...item, quantity: item.quantity + quantityToAdd }
        : item);
      else next = [...next, {
        id: `cart-${product.id}-${Date.now()}`,
        sellerType: product.sellerType,
        sellerId: product.sellerId,
        sellerName: provider.name,
        productId: product.id,
        quantity: quantityToAdd,
        unitPrice: product.pharmacyPriceAfterDiscount,
        discountPercentage: product.discountPercentage,
        productName: product.name,
        packageSize: product.packageSize,
        variant: product.variant,
        dosage: product.dosage,
        product,
        store: product.sellerType === 'store' ? provider as import('../models/data_types').Store : undefined,
        manufacturer: product.sellerType === 'manufacturer' ? provider as import('../models/data_types').Factory : undefined,
        consumerPrice: product.consumerPrice,
        pharmacyPriceAtPurchase: product.pharmacyPriceAfterDiscount,
      }];

      if (product.stockQuantity !== null) {
        report.added.push({ productName: line.productName, quantity: quantityToAdd });
      }
    });

    await Promise.all(promises);
    commitCart(next);
    return report;
  });

  const lifecycleLayoutRef = useRef(activeLayout);
  const lifecycleScopeRef = useRef(user ? `${user.role}:${user.id}` : 'anon');
  const networkWasConnectedRef = useRef<boolean | null>(null);
  lifecycleLayoutRef.current = activeLayout;
  lifecycleScopeRef.current = user ? `${user.role}:${user.id}` : 'anon';

  useEffect(() => {
    const appSubscription = RNAppState.addEventListener('change', (next) => {
      if (next === 'active') {
        revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
      }
    });

    let active = true;
    void NetInfo.fetch().then((state) => {
      if (active) networkWasConnectedRef.current = state.isConnected === true;
    });

    const networkSubscription = NetInfo.addEventListener((state) => {
      if (!active) return;
      const connected = state.isConnected === true;
      const previous = networkWasConnectedRef.current;
      if (previous === null) {
        networkWasConnectedRef.current = connected;
        return;
      }
      if (!previous && connected) {
        revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
      }
      networkWasConnectedRef.current = connected;
    });

    return () => {
      active = false;
      appSubscription.remove();
      networkSubscription();
    };
  }, []);

  const value = useMemo<AppStateContextValue>(() => ({
    language,
    setLanguage: setLanguageState,
    cart,
    addToCart,
    updateQuantity,
    removeFromCart,
    refreshCartPricing,
    cartTotal: cartRef.current.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    cartCount: cartRef.current.reduce((sum, item) => sum + item.quantity, 0),
    notifications,
    unreadNotifications: notifications.filter((item) => !item.read).length,
    markNotificationRead,
    orders,
    ordersLoading,
    ordersError,
    refreshOrders: () => {
      setOrdersLoading(true);
      if (!user?.id) {
        setOrdersLoading(false);
        setOrdersError('Unable to identify the current pharmacist');
        return Promise.resolve();
      }
      return iocContainer.getDatabase().getOwnOrdersAsync(user.id).then((result) => {
        setOrders(result);
        setOrdersLoading(false);
        setOrdersError('');
      }).catch((error) => {
        setOrdersLoading(false);
        setOrdersError(error instanceof Error ? error.message : 'Unable to refresh orders');
      });
    },
    createOrder,
    favoriteStores,
    toggleFavoriteStore,
    approveOrder,
    rejectOrder,
    completeOrder,
    cancelOrder,
    reorderOrder,
    favoriteProducts,
    toggleFavoriteProduct,
    isFavoriteProduct: (productId: string) => favoriteProducts.includes(productId),
    cartMutating,
    activeLayout,
    setActiveLayout,
  }), [language, cart, notifications, orders, ordersLoading, ordersError, favoriteStores, favoriteProducts, cartMutating, activeLayout]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState() {
  const context = useContext(AppStateContext);
  if (context === undefined) throw new Error('useAppState must be used within an AppStateProvider');
  return context;
}

function generateRequestKey() {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}
