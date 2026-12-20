export interface Product {
  id: string;
  name: string;
  description?: string;
  image?: string;
  specialtyId: string;
  sellerType: ProducerType;
  sellerId: string;
  manufacturer?: string;
  manufacturerId?: string;
  barcode?: string;
  dosage?: string;
  packageSize?: string;
  variant?: string;
  form?: string;
  consumerPrice: number;
  discountPercentage: number;
  pharmacyPriceAfterDiscount: number;
  stockQuantity: number | null;
  isAvailable: boolean;
  expiryDate?: string;
  activeIngredientIds?: string[];
  arabicName?: string;
  strength?: string;
  uses?: string;
}

export interface Specialty {
  id: string;
  legacyId?: string;
  name: string;
  description: string;
  image: string;
  isActive?: boolean;
}

export enum ProducerType {
  Store = 'store',
  Manufacturer = 'manufacturer',
}

export interface Producer {
  id: string;
  type: ProducerType;
  name: string;
  description: string;
  image: string;
  address?: string;
  location?: { latitude?: number; longitude?: number } | string;
  phone: string;
}

export type StoreStatus = 'active' | 'inactive';

export interface Store extends Producer {
  type: ProducerType.Store;
  openHours?: string;
  rating?: number;
  contactPerson: string;
  status: StoreStatus;
  minimumOrderValue: number;
}

export type ManufacturerStatus = 'active' | 'inactive';

export interface Factory extends Producer {
  type: ProducerType.Manufacturer;
  certification: string;
  productionCapacity: string;
  contactPerson: string;
  status: ManufacturerStatus;
  minimumOrderValue: number;
}

export interface CartItem {
  id: string;
  sellerType: 'store' | 'manufacturer';
  sellerId: string;
  sellerName: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  discountPercentage: number;
  productName: string;
  packageSize?: string;
  variant?: string;
  dosage?: string;
  product?: Product;
  store?: Store;
  manufacturer?: Factory;
  consumerPrice?: number;
  pharmacyPriceAtPurchase?: number;
}

export interface OrderLineSnapshot {
  productId: string;
  productName: string;
  dosage?: string;
  packageSize?: string;
  variant?: string;
  sellerId: string;
  sellerName: string;
  sellerType: 'store' | 'manufacturer';
  unitPrice: number;
  discountPercentage: number;
  quantity: number;
  lineTotal: number;
  consumerPrice?: number;
  pharmacyPriceAfterDiscount?: number;
  specialtyName?: string;
  minimumOrderValueSnapshot?: number;
}

export type OrderStatus = 'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled';

export interface Order {
  id: string;
  customerName?: string;
  sellerType?: 'store' | 'manufacturer';
  sellerId?: string;
  sellerName?: string;
  items: OrderLineSnapshot[];
  totalItems: number;
  totalDiscount: number;
  totalPrice: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt?: string;
  requestKey?: string;
  notes?: string;
  deliveredAt?: string;
  pharmacistId?: string;
  rejectionReason?: string;
  approvedAt?: string;
  confirmedAt?: string;
  rejectedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  stockDeducted?: boolean;
  stockDeductedAt?: string;
  stockRestoredAt?: string;
  subtotalAmount?: number;
  lineCount?: number;
  pharmacyName?: string;
  pharmacistEmail?: string;
  pharmacistPhone?: string;
}

export interface Pharmacy {
  id: string;
  name: string;
  description?: string;
  image?: string;
  address?: string;
  location?: { latitude?: number; longitude?: number };
  phone?: string;
  isActive?: boolean;
  openHours?: string;
}

export interface Advertisement {
  id: string;
  title: string;
  description?: string;
  image?: string;
  backgroundColor?: string;
  sortOrder?: number;
}

export interface StoreInput {
  name: string;
  contactPerson: string;
  phone: string;
  address: string;
  description?: string;
  image?: string;
  status: StoreStatus;
  minimumOrderValue: number;
  deliveryCoverage: DeliveryCoverage[];
}

export interface ManufacturerInput {
  name: string;
  contactPerson: string;
  phone: string;
  address: string;
  description?: string;
  image?: string;
  status: ManufacturerStatus;
  minimumOrderValue: number;
  deliveryCoverage: DeliveryCoverage[];
}

export interface ProductInput {
  name: string;
  dosage: string;
  description?: string;
  specialtyId: string;
  consumerPrice: number;
  discountPercentage: number;
  stockQuantity: number;
  image?: string;
  expiryDate?: string;
  isAvailable: boolean;
  packageSize?: string;
  variant?: string;
}

export type StockStatus = 'available' | 'low_stock' | 'out_of_stock';

export interface CheckoutValidationIssue {
  productId: string;
  productName: string;
  currentStock: number | null;
  requestedQuantity: number;
  reason: 'inactive-product' | 'inactive-provider' | 'unavailable' | 'insufficient-stock' | 'price-change' | 'discount-change';
  oldConsumerPrice?: number;
  currentConsumerPrice?: number;
  oldPharmacistPrice?: number;
  currentPharmacistPrice?: number;
  oldDiscount?: number;
  currentDiscount?: number;
  message?: string;
}

export interface OrderCreationItem {
  providerId: string;
  productId: string;
  quantity: number;
}

export interface OrderCreationResult {
  orderId: string;
  requestKey: string;
  subtotalAmount: number;
  totalAmount: number;
  discountAmount: number;
  totalQuantity: number;
  lineCount: number;
  status: OrderStatus;
  createdAt?: string;
  updatedAt?: string;
  notes?: string;
}

export interface OrderActionResult {
  orderId: string;
  status: 'confirmed' | 'rejected' | 'completed' | 'cancelled';
  rejectionReason?: string;
  confirmedAt?: string;
  completedAt?: string;
}

export type DeliveryCoverage = {
  governorateId: string;
  cityId?: string;
  areaId?: string;
  governorateName?: string;
  cityName?: string;
  areaName?: string;
  governorateNameAr?: string;
  cityNameAr?: string;
  areaNameAr?: string;
  governorateNameEn?: string;
  cityNameEn?: string;
  areaNameEn?: string;
};

export type AdminProductOverviewFilters = {
  search?: string;
  category?: string;
  providerType?: 'all' | 'store' | 'manufacturer';
  stock?: 'all' | 'available' | 'low_stock' | 'out_of_stock';
  availability?: 'all' | 'active' | 'inactive';
  sortMode?: 'name' | 'priceAsc' | 'priceDesc' | 'discount' | 'stockAsc' | 'stockDesc';
  sortExplicit?: boolean;
};

export interface AdminProductOverviewPage {
  products: Product[];
  categories: Specialty[];
  storeNames: Record<string, string>;
  manufacturerNames: Record<string, string>;
  nextOffset: number;
  hasMore: boolean;
  queryTooBroad?: boolean;
}

export interface BestPriceOfferPage {
  products: Product[];
  nextOffset: number;
  hasMore: boolean;
}

export interface SearchOffer {
  providerId: string;
  providerName: string;
  providerType: 'store' | 'manufacturer';
  productId: string;
  productName: string;
  arabicName?: string;
  strength?: string;
  dosage?: string;
  packageSize?: string;
  barcode?: string;
  description?: string;
  uses?: string;
  certification?: string;
  category?: string;
  activeIngredientIds: string[];
  activeIngredientNames: string[];
  imageUrl?: string;
  consumerPrice: number;
  discountPercentage: number;
  pharmacistPrice: number;
  stockQuantity: number | null;
  isAvailable: boolean;
}

export interface SearchOfferPage {
  offers: SearchOffer[];
  nextOffset: number;
  hasMore: boolean;
  totalCount?: number;
  queryTooBroad?: boolean;
}

export interface CatalogOfferSummary {
  providerId: string;
  providerName: string;
  providerType: 'store' | 'manufacturer';
  consumerPrice: number;
  discountPercentage: number;
  pharmacistPrice: number;
  stockQuantity: number | null;
  isAvailable: boolean;
}

export interface CatalogSearchProduct {
  id: string;
  name: string;
  arabicName?: string;
  description?: string;
  dosage?: string;
  strength?: string;
  packageSize?: string;
  barcode?: string;
  uses?: string;
  certification?: string;
  category?: string;
  activeIngredientIds: string[];
  activeIngredientNames: string[];
  availableOfferCount: number;
  availableOffers: CatalogOfferSummary[];
}

export interface CatalogSearchPage {
  products: CatalogSearchProduct[];
  nextOffset: number;
  hasMore: boolean;
  totalCount?: number;
  queryTooBroad?: boolean;
}

export interface AlternativeSearchProduct extends CatalogSearchProduct {
  matchLevel: 1;
}

export interface AlternativeSearchPage {
  products: AlternativeSearchProduct[];
  nextOffset: number;
  hasMore: boolean;
}

export interface StorePage {
  stores: Store[];
  nextOffset: number;
  hasMore: boolean;
}

export interface ManufacturerPage {
  manufacturers: Factory[];
  nextOffset: number;
  hasMore: boolean;
}

export interface BulkOfferImportRow {
  productId: string;
  consumerPrice: number;
  discountPercentage: number;
  stockQuantity: number | null;
}

export interface BulkOfferImportResult {
  inserted: number;
  updated: number;
  deleted: number;
  retained: number;
  unavailable: number;
  unchanged: number;
  rejected: number;
}

export type NotificationRole = 'admin' | 'pharmacist';
export type NotificationEntityType = 'pharmacist' | 'order' | 'offer' | string;
export type NotificationEventType =
  | 'pharmacist_pending'
  | 'order_pending'
  | 'offer_low_stock'
  | 'offer_out_of_stock'
  | (string & {});
export type PushPlatform = 'ios' | 'android' | 'web' | 'other';

export interface NotificationRecord {
  id: string;
  eventId: string;
  eventType: NotificationEventType;
  audienceRole: NotificationRole;
  entityType: NotificationEntityType;
  entityId: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  notifications: NotificationRecord[];
  nextOffset: number;
  hasMore: boolean;
}

export interface PushDeviceRegistration {
  id: string;
  accountId: string;
  pushToken: string;
  platform: PushPlatform;
  deviceName: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string | null;
}

export interface NotificationPresentation {
  titleKey?: string;
  messageKey?: string;
  navigation?: {
    layout: 'pharmacist' | 'admin' | 'shared';
    entityType: NotificationEntityType;
    entityId: string;
  };
}

/** Compatibility aliases for the existing deployed Admin foundation. */
export type AdminNotificationEventType = NotificationEventType;
export type AdminPushPlatform = PushPlatform;
export type AdminNotification = NotificationRecord;
export type AdminNotificationPage = NotificationPage;
export type AdminPushDeviceRegistration = PushDeviceRegistration;

export type NotificationRealtimeStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

export interface NotificationRealtimeCallbacks {
  onRecipientChange: (eventType: 'INSERT' | 'UPDATE' | 'DELETE', recipientId: string, record: Record<string, unknown>) => void;
  onRelatedChange?: (table: 'profiles' | 'orders' | 'product_offers', eventType: 'INSERT' | 'UPDATE' | 'DELETE', record: Record<string, unknown>) => void;
  onStatus?: (status: NotificationRealtimeStatus) => void;
}

export interface PushDeviceRegistration {
  id: string;
  accountId: string;
  pushToken: string;
  platform: PushPlatform;
  deviceName: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string | null;
}