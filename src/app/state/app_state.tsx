import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState as RNAppState } from 'react-native';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { defaultLanguage, t, type LanguageCode } from '../i18n';
import { iocContainer } from '../models/ioc_container';
import type { CartItem, CheckoutValidationIssue, Order, OrderLineSnapshot, NotificationRecord } from '../models/data_types';
import { useAuthState } from './auth_state';
import { invalidateLayoutCache, invalidateLayoutCachePrefix, revalidateActiveLayout, readLayoutCache, writeLayoutCache, clearLayoutCachePrefix } from './layout_cache';
import { configureForegroundNotifications, deactivatePushNotificationsForAccount, registerPushNotificationsForAccount, subscribePushTokenChanges } from '../services/push_notifications';

export type NotificationItem = NotificationRecord;

function generateRequestKey(): string {
  const cryptoApi = globalThis as typeof globalThis & { crypto?: { randomUUID?: () => string } };
  if (cryptoApi.crypto?.randomUUID) return cryptoApi.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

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
  notificationsLoading: boolean;
  notificationsLoadingMore: boolean;
  notificationsError: string;
  notificationsHasMore: boolean;
  unreadNotifications: number;
  unreadNotificationsLoading: boolean;
  unreadNotificationsError: string;
  offerInvalidationVersion: number;
  orderInvalidationVersion: number;
  refreshUnreadNotifications: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  loadMoreNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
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

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { user } = useAuthState();
  const [language, setLanguageState] = useState<LanguageCode>(defaultLanguage);
  const [cart, setCart] = useState<CartItem[]>([]);
  const cartRef = useRef<CartItem[]>([]);
  const cartMutationQueue = useRef( Promise.resolve());
  const cartMutationPending = useRef(0);
  const [cartMutating, setCartMutating] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsLoadingMore, setNotificationsLoadingMore] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');
  const [notificationsHasMore, setNotificationsHasMore] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadNotificationsLoading, setUnreadNotificationsLoading] = useState(false);
  const [unreadNotificationsError, setUnreadNotificationsError] = useState('');
  const [favoriteStores, setFavoriteStores] = useState<string[]>(['store-1']);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [favoriteProducts, setFavoriteProducts] = useState<string[]>([]);
  const [activeLayout, setActiveLayout] = useState('dashboard');
  const [offerInvalidationVersion, setOfferInvalidationVersion] = useState(0);
  const [orderInvalidationVersion, setOrderInvalidationVersion] = useState(0);
  const notificationOffsetRef = useRef(0);
  const notificationLoadingRef = useRef(false);
  const notificationGenerationRef = useRef(0);
  const notificationCacheScope = user?.id && user?.role ? `${user.role}:${user.id}` : 'anon';
  const pushAccountScopeRef = useRef<string | null>(null);
  const pushUserRef = useRef<{ id: string; role: 'admin' | 'pharmacist' } | null>(null);

  const orderRequestKeyRef = useRef<string | null>(null);
  const orderRequestFingerprintRef = useRef<string | null>(null);

  const unreadCountInFlightRef = useRef(false);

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

  const refreshNotifications = async () => {
    if (!user?.role || !user?.id) {
      setNotifications([]);
      notificationOffsetRef.current = 0;
      setNotificationsHasMore(false);
      return;
    }
    if (notificationLoadingRef.current) return;
    notificationLoadingRef.current = true;
    const generation = ++notificationGenerationRef.current;
    setNotificationsLoading(true);
    setNotificationsError('');

    const cacheKey = `${notificationCacheScope}:notifications:first:25`;
    const cached = await readLayoutCache<NotificationItem[]>(cacheKey);
    if (generation === notificationGenerationRef.current && cached?.data) {
      setNotifications(cached.data);
      setNotificationsLoading(false);
    }

    try {
      const page = await iocContainer.getDatabase().getNotificationsAsync(user.role, 0, 25);
      if (generation !== notificationGenerationRef.current) return;
      notificationOffsetRef.current = page.nextOffset;
      setNotifications(page.notifications);
      setNotificationsHasMore(page.hasMore);
      await writeLayoutCache(cacheKey, page.notifications);
    } catch (error) {
      if (generation === notificationGenerationRef.current) {
        setNotificationsError(error instanceof Error ? error.message : 'Unable to load notifications');
      }
    } finally {
      notificationLoadingRef.current = false;
      if (generation === notificationGenerationRef.current) setNotificationsLoading(false);
    }
  };

  const loadMoreNotifications = async () => {
    if (!user?.role || !notificationsHasMore || notificationsLoadingMore || notificationLoadingRef.current) return;
    setNotificationsLoadingMore(true);
    const offset = notificationOffsetRef.current;
    try {
      const page = await iocContainer.getDatabase().getNotificationsAsync(user.role, offset, 25);
      setNotifications((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        const merged = [...previous, ...page.notifications.filter((item) => !seen.has(item.id))];
        void writeLayoutCache(`${notificationCacheScope}:notifications:page:${offset}`, merged);
        return merged;
      });
      notificationOffsetRef.current = page.nextOffset;
      setNotificationsHasMore(page.hasMore);
    } catch (error) {
      setNotificationsError(error instanceof Error ? error.message : 'Unable to load more notifications');
    } finally {
      setNotificationsLoadingMore(false);
    }
  };

  const markNotificationRead = async (id: string) => {
    const existing = notifications.find((notification) => notification.id === id);
    if (!existing || existing.readAt) return;
    const success = await iocContainer.getDatabase().markNotificationReadAsync(id);
    if (!success) throw new Error('Unable to mark notification as read');
    setNotifications((previous) => {
      const updated = previous.map((notification) => notification.id === id
        ? { ...notification, readAt: new Date().toISOString() }
        : notification);
      void writeLayoutCache(`${notificationCacheScope}:notifications:first:25`, updated);
      return updated;
    });
    invalidateLayoutCache(`${notificationCacheScope}:notifications:first:25`);
    setUnreadNotifications((previous) => {
      const next = Math.max(0, previous - 1);
      void writeLayoutCache(`${notificationCacheScope}:notifications:unread`, next);
      return next;
    });
    await refreshUnreadNotifications();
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
  pushUserRef.current = user ? { id: user.id, role: user.role } : null;

  useEffect(() => {
    const appSubscription = RNAppState.addEventListener('change', (next) => {
      if (next === 'active') {
        revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
        void refreshNotifications();
        void refreshUnreadNotifications();
        const currentPush = pushUserRef.current;
        if (currentPush) void registerPushNotificationsForAccount(currentPush.id, currentPush.role);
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
        void refreshNotifications();
        void refreshUnreadNotifications();
        const currentPush = pushUserRef.current;
        if (currentPush) void registerPushNotificationsForAccount(currentPush.id, currentPush.role);
      }
      networkWasConnectedRef.current = connected;
    });

    return () => {
      active = false;
      appSubscription.remove();
      networkSubscription();
    };
  }, []);

  useEffect(() => {
    notificationOffsetRef.current = 0;
    notificationGenerationRef.current += 1;
    if (!user?.id) {
      setNotifications([]);
      setUnreadNotifications(0);
      setNotificationsHasMore(false);
      setNotificationsError('');
      setNotificationsLoading(false);
      return;
    }

    void refreshNotifications();
    void refreshUnreadNotifications();

    const unsubscribe = iocContainer.getDatabase().subscribeNotifications(
      user.id,
      user.role,
      {
        onRecipientChange: () => {
          void refreshNotifications();
          void refreshUnreadNotifications();
          invalidateLayoutCache(`${notificationCacheScope}:notifications:first:25`);
          if (user.role === 'pharmacist') {
            setOfferInvalidationVersion((previous) => previous + 1);
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          }
        },
        onRelatedChange: (table) => {
          const scope = `${user.role}:${user.id}`;
          if (user.role === 'pharmacist') {
            if (table === 'orders') {
              setOrderInvalidationVersion((previous) => previous + 1);
              void iocContainer.getDatabase().getOwnOrdersAsync(user.id).then((result) => {
                setOrders(result);
                setOrdersLoading(false);
                setOrdersError('');
              }).catch((error) => {
                setOrdersError(error instanceof Error ? error.message : 'Unable to refresh orders');
                setOrdersLoading(false);
              });
            }
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          } else if (table === 'profiles') {
            clearLayoutCachePrefix('admin:pharmacists:', scope);
            clearLayoutCachePrefix('admin:pharmacist-detail:', scope);
            clearLayoutCachePrefix('admin:dashboard:', scope);
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          } else if (table === 'orders') {
            clearLayoutCachePrefix('admin:orders:', scope);
            clearLayoutCachePrefix('admin:order-detail:', scope);
            clearLayoutCachePrefix('admin:dashboard:', scope);
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          } else if (table === 'product_offers') {
            clearLayoutCachePrefix('admin:offers:', scope);
            clearLayoutCachePrefix('admin:offer-detail:', scope);
            clearLayoutCachePrefix('admin:provider-detail:', scope);
            clearLayoutCachePrefix('admin:products:', scope);
            clearLayoutCachePrefix('admin:dashboard:', scope);
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          }
        },
        onStatus: (status) => {
          if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            void refreshNotifications();
            void refreshUnreadNotifications();
            revalidateActiveLayout(lifecycleLayoutRef.current, lifecycleScopeRef.current);
          }
        },
      },
    );

    return () => {
      unsubscribe();
    };
  }, [user?.id, user?.role]);

  useEffect(() => {
    configureForegroundNotifications();
    const subscription = subscribePushTokenChanges(() => {
      const current = pushUserRef.current;
      if (current) void registerPushNotificationsForAccount(current.id, current.role);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!user?.id) {
      if (pushAccountScopeRef.current) {
        const [previousRole, previousId] = pushAccountScopeRef.current.split(':');
        if (previousId) void deactivatePushNotificationsForAccount(previousId, previousRole as 'admin' | 'pharmacist');
        pushAccountScopeRef.current = null;
      }
      return;
    }

    const currentScope = `${user.role}:${user.id}`;
    if (pushAccountScopeRef.current && pushAccountScopeRef.current !== currentScope) {
      const [previousRole, previousId] = pushAccountScopeRef.current.split(':');
      if (previousId) void deactivatePushNotificationsForAccount(previousId, previousRole as 'admin' | 'pharmacist');
    }
    pushAccountScopeRef.current = currentScope;
    void registerPushNotificationsForAccount(user.id, user.role);
    const sessionRetry = setTimeout(() => {
      if (pushUserRef.current?.id === user.id && pushUserRef.current.role === user.role) {
        void registerPushNotificationsForAccount(user.id, user.role);
      }
    }, 1500);

    return () => {
      clearTimeout(sessionRetry);
    };
  }, [user?.id, user?.role]);

  const refreshUnreadNotifications = async () => {
    if (!user?.id || !user?.role) {
      setUnreadNotifications(0);
      setUnreadNotificationsError('');
      return;
    }
    if (unreadCountInFlightRef.current) return;
    unreadCountInFlightRef.current = true;
    setUnreadNotificationsLoading(true);
    setUnreadNotificationsError('');
    const cacheKey = `${notificationCacheScope}:notifications:unread`;

    const cached = await readLayoutCache<number>(cacheKey);
    if (cached?.data !== undefined) setUnreadNotifications(cached.data);

    try {
      const count = await iocContainer.getDatabase().countUnreadNotificationsAsync();
      setUnreadNotifications(count);
      await writeLayoutCache(cacheKey, count);
    } catch (error) {
      setUnreadNotificationsError(error instanceof Error ? error.message : 'Unable to load unread notifications');
    } finally {
      unreadCountInFlightRef.current = false;
      setUnreadNotificationsLoading(false);
    }
  };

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
    notificationsLoading,
    notificationsLoadingMore,
    notificationsError,
    notificationsHasMore,
    unreadNotifications,
    unreadNotificationsLoading,
    unreadNotificationsError,
    offerInvalidationVersion,
    orderInvalidationVersion,
    refreshUnreadNotifications,
    refreshNotifications,
    loadMoreNotifications,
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
  }), [language, cart, notifications, notificationsLoading, notificationsLoadingMore, notificationsError, notificationsHasMore, unreadNotifications, unreadNotificationsLoading, unreadNotificationsError, offerInvalidationVersion, orderInvalidationVersion, orders, ordersLoading, ordersError, favoriteStores, favoriteProducts, cartMutating, activeLayout]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState() {
  const context = useContext(AppStateContext);
  if (context === undefined) throw new Error('useAppState must be used within an AppStateProvider');
  return context;
}
