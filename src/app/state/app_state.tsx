import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { defaultLanguage, t, type LanguageCode } from '../i18n';
import { iocContainer } from '../models/ioc_container';
import type { CartItem, CheckoutValidationIssue, Order, OrderLineSnapshot } from '../models/data_types';
import { useAuthState } from './auth_state';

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
    limited: Array<{ productName: string; requested: number; added: number; available: number }>;
    skipped: Array<{ productName: string; reason: string }>;
  }>;
  favoriteProducts: string[];
  toggleFavoriteProduct: (productId: string) => void;
  isFavoriteProduct: (productId: string) => boolean;
  cartMutating: boolean;
  adminOrdersRefreshVersion: number;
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
  const [adminOrdersRefreshVersion, setAdminOrdersRefreshVersion] = useState(0);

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
    if (!product || !product.isAvailable || product.stockQuantity <= 0 || quantity > product.stockQuantity) {
      throw new Error('Requested product is unavailable');
    }

    const provider = product.sellerType === 'store'
      ? await database.getStoreByIdAsync(providerId)
      : await database.getFactoryByIdAsync(providerId);
    if (!provider || provider.status !== 'active') throw new Error('The product provider is currently inactive');

    const previous = cartRef.current;
    const existing = previous.find((item) => item.sellerId === providerId && item.productId === productId);
    if (existing) {
      if (existing.quantity + quantity > product.stockQuantity) throw new Error('Requested quantity exceeds available stock');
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
    if (!product || !product.isAvailable || quantity > product.stockQuantity) throw new Error('Requested quantity exceeds available stock');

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
      if (!product.isAvailable || product.stockQuantity <= 0) {
        issues.push({ productId: item.productId, productName: item.productName, currentStock: product.stockQuantity, requestedQuantity: item.quantity, reason: 'inactive-product' });
      }
      if (product.stockQuantity < item.quantity) {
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
      void setFavoriteStorageItem(`medsupply.favorites.products.${user.id}`, JSON.stringify(next));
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
      setAdminOrdersRefreshVersion((value) => value + 1);
      let refreshError: string | undefined;
      const persistedTimestamp = result.confirmedAt;
      setOrders((previous) => previous.map((item) => item.id === result.orderId
        ? { ...item, status: 'confirmed', ...(persistedTimestamp ? { confirmedAt: persistedTimestamp } : {}) }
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
        const persisted = await iocContainer.getDatabase().getAllOrdersAsync();
        setOrders(persisted);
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
      setAdminOrdersRefreshVersion((value) => value + 1);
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
    limited: Array<{ productName: string; requested: number; added: number; available: number }>;
    skipped: Array<{ productName: string; reason: string }>;
  }> => enqueueCartMutation(async () => {
    const order = orders.find((item) => item.id === orderId);
    const report = { added: [] as Array<{ productName: string; quantity: number }>, limited: [] as Array<{ productName: string; requested: number; added: number; available: number }>, skipped: [] as Array<{ productName: string; reason: string }> };
    if (!order || order.pharmacistId !== user?.id) {
      report.skipped.push({ productName: 'Order', reason: 'Order not found or access is not permitted' });
      return Promise.resolve(report);
    }

    const database = iocContainer.getDatabase();
    let next = cartRef.current.map((item) => ({ ...item }));

    const promises = order.items.map(async (line) => {
      const product = await iocContainer.getSupabaseProviders().getOfferByProviderProduct(line.sellerId, line.productId);
      if (!product) { report.skipped.push({ productName: line.productName, reason: 'Product no longer exists' }); return; }
      if (!product.isAvailable || product.stockQuantity <= 0) { report.skipped.push({ productName: line.productName, reason: 'Product is inactive or out of stock' }); return; }

      const provider = product.sellerType === 'store'
        ? await database.getStoreByIdAsync(product.sellerId)
        : await database.getFactoryByIdAsync(product.sellerId);
      if (!provider || provider.status !== 'active') { report.skipped.push({ productName: line.productName, reason: product.sellerType === 'store' ? 'Store is inactive' : 'Manufacturer is inactive' }); return; }

      const existing = next.find((item) => item.sellerId === line.sellerId && item.productId === product.id);
      const existingQuantity = existing?.quantity ?? 0;
      const quantityToAdd = Math.max(0, Math.min(line.quantity, product.stockQuantity - existingQuantity));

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

      if (quantityToAdd < line.quantity) report.limited.push({ productName: line.productName, requested: line.quantity, added: quantityToAdd, available: product.stockQuantity });
      else report.added.push({ productName: line.productName, quantity: quantityToAdd });
    });

    await Promise.all(promises);
    commitCart(next);
    return report;
  });

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0), [cart]);
  const unreadNotifications = useMemo(() => notifications.filter((notification) => !notification.read).length, [notifications]);

  const value = useMemo<AppStateContextValue>(() => ({
    language, setLanguage: (next) => {
      setLanguageState(next);
      void AsyncStorage.setItem('medsupply.language', next);
    }, cart, addToCart, updateQuantity, removeFromCart,
    refreshCartPricing,
    cartTotal, cartCount, notifications, unreadNotifications, markNotificationRead,
    orders, ordersLoading, ordersError, refreshOrders: async () => {
      if (ordersLoading) return;
      setOrdersLoading(true);
      try {
        const database = iocContainer.getDatabase();
        if (!user?.id) {
          setOrders([]);
          setOrdersError('');
          return;
        }
        const result = await database.getOwnOrdersAsync(user.id);
        setOrders(result);
        setOrdersError('');
      } catch (error) {
        setOrdersError(error instanceof Error ? error.message : 'Unknown error');
      } finally {
        setOrdersLoading(false);
      }
    }, createOrder, approveOrder, rejectOrder, completeOrder, cancelOrder, favoriteStores, toggleFavoriteStore, reorderOrder,
    favoriteProducts, toggleFavoriteProduct, isFavoriteProduct: (productId) => favoriteProducts.includes(productId),
    cartMutating, adminOrdersRefreshVersion,
  }), [language, cart, cartCount, cartTotal, notifications, unreadNotifications, orders, ordersLoading, ordersError, favoriteStores, favoriteProducts, cartMutating, adminOrdersRefreshVersion]);

  useEffect(() => {
    void AsyncStorage.getItem('medsupply.language').then((stored) => {
      if (stored === 'ar' || stored === 'en') setLanguageState(stored);
    }).catch(() => setLanguageState(defaultLanguage));
  }, []);

  useEffect(() => {
    let active = true;
    if (!user?.id || user.role !== 'pharmacist') {
      setOrders([]);
      setOrdersLoading(false);
      setOrdersError('');
      return () => { active = false; };
    }
    setOrdersLoading(true);
    setOrdersError('');
    void (async () => {
      try {
        console.info('[DIAG][orders] effect entry', { userId: user.id, role: user.role });

        console.info('[DIAG][orders] before database retrieval');
        const database = iocContainer.getDatabase();
        console.info('[DIAG][orders] after database retrieval', { databaseType: typeof database });

        console.info('[DIAG][orders] before getOwnOrdersAsync invocation', {
          methodType: typeof database.getOwnOrdersAsync,
        });
        const persisted = await database.getOwnOrdersAsync(user.id);
        console.info('[DIAG][orders] getOwnOrdersAsync returned', {
          valueType: typeof persisted,
          isArray: Array.isArray(persisted),
          itemCount: Array.isArray(persisted) ? persisted.length : undefined,
        });

        if (active) setOrders(persisted);
        console.info('[DIAG][orders] completion', { active });
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught);
        const stack = caught instanceof Error ? caught.stack : undefined;
        console.error('[DIAG][orders] error', { message, stack });
        if (active) setOrdersError(caught instanceof Error ? caught.message : 'Unable to load orders.');
      } finally {
        if (active) setOrdersLoading(false);
      }
    })();

    return () => { active = false; };
  }, [user?.id, user?.role]);

  useEffect(() => {
    let active = true;

    const key = user?.id ? `medsupply.favorites.products.${user.id}` : null;
    if (!key) { setFavoriteProducts([]); return; }

    void (async () => {
      try {
        const stored = await getFavoriteStorageItem(key);
        if (!active) return;
        setFavoriteProducts(parseFavoriteProductIds(stored));
      } catch (caught) {
        console.error('[favorites] unexpected favorites load error', {
          key,
          operation: 'favorites load',
          error: caught instanceof Error ? caught.message : String(caught),
        });
        if (active) setFavoriteProducts([]);
      }
    })();

    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (cartMutationPending.current === 0) cartRef.current = cart;
  }, [cart]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export default function AppStateModule() { return null; }

export function useAppState(): AppStateContextValue {
  const context = useContext(AppStateContext);
  if (!context) throw new Error('useAppState must be used within AppStateProvider');
  return context;
}

const favoriteStorageMemory = new Map<string, string>();

async function getFavoriteStorageItem(key: string): Promise<string | null> {
  try {
    const stored = await AsyncStorage.getItem(key);
    if (stored !== null) favoriteStorageMemory.set(key, stored);
    return stored;
  } catch (caught) {
    const browserStorage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    try {
      if (browserStorage) {
        const stored = browserStorage.getItem(key);
        if (stored !== null) favoriteStorageMemory.set(key, stored);
        return stored;
      }
    } catch (fallbackError) {
      console.error('[favorites] browser storage fallback failed', { key, fallbackError });
    }
    const memoryValue = favoriteStorageMemory.get(key);
    console.error('[favorites] AsyncStorage getItem failed; using compatible fallback', {
      key,
      operation: 'getItem',
      error: caught instanceof Error ? caught.message : String(caught),
      memoryFallback: memoryValue !== undefined,
    });
    return memoryValue ?? null;
  }
}

async function setFavoriteStorageItem(key: string, value: string): Promise<void> {
  favoriteStorageMemory.set(key, value);
  try {
    await AsyncStorage.setItem(key, value);
  } catch (caught) {
    const browserStorage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    try {
      if (browserStorage) {
        browserStorage.setItem(key, value);
        return;
      }
    } catch (fallbackError) {
      console.error('[favorites] browser storage fallback failed', { key, fallbackError });
    }
    console.error('[favorites] AsyncStorage setItem failed; value retained in memory', {
      key,
      operation: 'setItem',
      error: caught instanceof Error ? caught.message : String(caught),
    });
  }
}

function parseFavoriteProductIds(stored: string | null): string[] {
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed)) return parsed.filter((value): value is string => typeof value === 'string');
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const candidate = record.ids ?? record.favorites ?? record.productIds;
      if (Array.isArray(candidate)) return candidate.filter((value): value is string => typeof value === 'string');
    }
  } catch {
    const commaSeparated = stored.split(',').map((value) => value.trim()).filter(Boolean);
    if (commaSeparated.length > 0) return commaSeparated;
  }
  return [];
}

function generateRequestKey(): string {
  const cryptoApi = globalThis as typeof globalThis & { crypto?: { randomUUID?: () => string } };
  if (cryptoApi.crypto?.randomUUID) return cryptoApi.crypto.randomUUID();
  const template = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  return template.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
