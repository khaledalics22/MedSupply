import { supabase } from '../../lib/supabase';
import type {
  Factory,
  ManufacturerInput,
  Product,
  ProductInput,
  Store,
  StoreInput,
  Specialty,
  OrderCreationItem,
  OrderCreationResult,
  OrderActionResult,
  Order,
  OrderStatus,
  OrderLineSnapshot,
  DeliveryCoverage,
  AdminProductOverviewFilters,
  AdminProductOverviewPage,
  BestPriceOfferPage,
  AlternativeSearchPage,
  AlternativeSearchProduct,
  CatalogOfferSummary,
  CatalogSearchPage,
  CatalogSearchProduct,
  SearchOffer,
  SearchOfferPage,
  StorePage,
  ManufacturerPage,
  BulkOfferImportRow,
  BulkOfferImportResult,
} from './data_types';
import { ProducerType } from './data_types';
import { calculatePharmacistPrice } from './database';

export class SupabaseProviderDatabase {
  private eligibilityCache: {
    userId: string;
    expiresAt: number;
    promise: Promise<{ mode: 'admin' | 'unfiltered' | 'filtered'; storeIds: Set<string>; manufacturerIds: Set<string> }>;
  } | null = null;

  private async getDeliveryEligibility(): Promise<{ mode: 'admin' | 'unfiltered' | 'filtered'; storeIds: Set<string>; manufacturerIds: Set<string> }> {
    const client = supabase;
    if (!client) return { mode: 'filtered', storeIds: new Set(), manufacturerIds: new Set() };

    const { data: authData, error: authError } = await client.auth.getUser();
    const userId = authData?.user?.id;
    if (authError || !userId) return { mode: 'filtered', storeIds: new Set(), manufacturerIds: new Set() };

    if (this.eligibilityCache?.userId === userId) {
      const now = Date.now();
      if (this.eligibilityCache.expiresAt > now) return this.eligibilityCache.promise;
    }

    const promise = (async () => {
      const { data: profile, error: profileError } = await client
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle();

      if (profileError || !profile) return { mode: 'filtered' as const, storeIds: new Set<string>(), manufacturerIds: new Set<string>() };
      if (profile.role === 'admin') return { mode: 'admin' as const, storeIds: new Set<string>(), manufacturerIds: new Set<string>() };
      if (profile.role !== 'pharmacist') return { mode: 'filtered' as const, storeIds: new Set<string>(), manufacturerIds: new Set<string>() };

      const { data, error } = await client.rpc('list_eligible_providers');
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

      const storeIds = new Set<string>();
      const manufacturerIds = new Set<string>();
      for (const row of data ?? []) {
        const provider = row as Record<string, unknown>;
        const providerId = String(provider.id ?? '').trim();
        if (!providerId) continue;
        if (provider.provider_type === 'store') storeIds.add(providerId);
        if (provider.provider_type === 'manufacturer') manufacturerIds.add(providerId);
      }

      return { mode: 'filtered' as const, storeIds, manufacturerIds };
    })();

    this.eligibilityCache = { userId, expiresAt: Date.now() + 1000 * 60 * 5, promise }; // 5 minutes TTL
    return promise;
  }

  private mapStore(row: Record<string, unknown>): Store {
    return {
      id: String(row.id),
      type: ProducerType.Store,
      name: String(row.name ?? ''),
      description: String(row.description ?? 'No description available'),
      image: String(row.image_url ?? `https://picsum.photos/seed/store-${row.id}/100`),
      address: row.address ? String(row.address) : undefined,
      location: row.location ? row.location as string : undefined,
      phone: String(row.phone ?? ''),
      contactPerson: String(row.contact_person ?? ''),
      status: row.status === 'inactive' ? 'inactive' : 'active',
      openHours: row.open_hours ? String(row.open_hours) : 'Not specified',
      rating: row.rating === null || row.rating === undefined ? 0 : Number(row.rating),
      minimumOrderValue: row.minimum_order_value == null ? 0 : Number(row.minimum_order_value),
    };
  }

  private mapFactory(row: Record<string, unknown>): Factory {
    return {
      id: String(row.id),
      type: ProducerType.Manufacturer,
      name: String(row.name ?? ''),
      description: String(row.description ?? 'No description available'),
      image: String(row.image_url ?? `https://picsum.photos/seed/factory-${row.id}/100`),
      address: row.address ? String(row.address) : undefined,
      location: row.location ? row.location as string : row.address ? String(row.address) : undefined,
      phone: String(row.phone ?? ''),
      contactPerson: String(row.contact_person ?? ''),
      certification: String(row.certification ?? 'Pending'),
      productionCapacity: String(row.production_capacity ?? 'Not specified'),
      status: row.status === 'inactive' ? 'inactive' : 'active',
      minimumOrderValue: row.minimum_order_value == null ? 0 : Number(row.minimum_order_value),
    };
  }

  private mapProduct(row: Record<string, unknown>): Product {
    const consumerPrice = Number(row.consumer_price ?? 0);
    const discount = Number(row.discount_percentage ?? 0);
    const pharmacyPrice = row.pharmacist_price_after_discount == null ? calculatePharmacistPrice(consumerPrice, discount) : Number(row.pharmacist_price_after_discount);
    return {
      id: String(row.id), name: String(row.name ?? ''), description: row.description ? String(row.description) : undefined,
      image: row.image_url ? String(row.image_url) : undefined, specialtyId: String(row.specialty_id ?? 'general'),
      sellerType: row.store_id ? ProducerType.Store : ProducerType.Manufacturer,
      sellerId: row.store_id ? String(row.store_id) : String(row.manufacturer_id),
      manufacturerId: row.source_manufacturer_id ? String(row.source_manufacturer_id) : undefined,
      manufacturer: String(row.provider_name ?? '') || undefined,
      dosage: row.dosage ? String(row.dosage) : undefined, packageSize: row.package_size ? String(row.package_size) : undefined,
      variant: row.variant ? String(row.variant) : undefined, barcode: row.barcode ? String(row.barcode) : undefined,
      expiryDate: row.expiry_date ? String(row.expiry_date) : undefined,
      consumerPrice, discountPercentage: discount, pharmacyPriceAfterDiscount: pharmacyPrice,
      stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
      isAvailable: Boolean(row.is_available),
    };
  }

  private mapOrder(row: Record<string, unknown>): Order {
    const items: OrderLineSnapshot[] = [];
    const groups = Array.isArray(row.order_provider_groups) ? row.order_provider_groups : [];
    const profileData = row.profiles;
    const profile = Array.isArray(profileData)
      ? profileData[0] as Record<string, unknown> | undefined
      : profileData as Record<string, unknown> | undefined;

    for (const rawGroup of groups) {
      const group = rawGroup as Record<string, unknown>;
      const itemRows = Array.isArray(group.order_items) ? group.order_items : [];
      for (const rawItem of itemRows) {
        const item = rawItem as Record<string, unknown>;
        items.push({
          productId: item.product_id ? String(item.product_id) : '',
          productName: String(item.product_name_snapshot ?? item.product_name ?? ''),
          dosage: item.dosage_snapshot != null ? String(item.dosage_snapshot) : (item.dosage != null ? String(item.dosage) : undefined),
          packageSize: item.package_size_snapshot != null ? String(item.package_size_snapshot) : (item.package_size != null ? String(item.package_size) : undefined),
          variant: item.strength_snapshot != null ? String(item.strength_snapshot) : (item.variant != null ? String(item.variant) : undefined),
          sellerId: String(group.store_id ?? group.manufacturer_id ?? item.provider_id ?? ''),
          sellerName: String(group.provider_name ?? item.provider_name_snapshot ?? 'Unknown provider'),
          sellerType: String(group.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
          unitPrice: Number(item.pharmacist_price_snapshot ?? item.final_unit_price ?? 0),
          discountPercentage: Number(item.discount_percentage_snapshot ?? item.discount_percentage ?? 0),
          quantity: Number(item.quantity ?? 0),
          lineTotal: Number(item.line_total ?? item.line_subtotal_after_discount ?? 0),
          consumerPrice: Number(item.consumer_price_snapshot ?? item.consumer_unit_price ?? 0),
          pharmacyPriceAfterDiscount: Number(item.pharmacist_price_snapshot ?? item.final_unit_price ?? 0),
          specialtyName: item.specialty_name != null ? String(item.specialty_name) : undefined,
          minimumOrderValueSnapshot: Number(group.minimum_order_value_snapshot ?? 0),
        });
      }
    }

    const subtotal = Number(row.subtotal ?? 0);
    const total = Number(row.total ?? subtotal);
    const consumerSubtotal = items.reduce((sum, item) => sum + (item.consumerPrice ?? item.unitPrice) * item.quantity, 0);
    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const derivedDiscount = Math.max(0, consumerSubtotal - subtotal);

    return {
      id: String(row.id),
      requestKey: row.request_key == null ? undefined : String(row.request_key),
      notes: row.notes == null ? undefined : String(row.notes),
      customerName: profile?.full_name ? String(profile.full_name) : undefined,
      pharmacistId: row.pharmacist_id == null ? undefined : String(row.pharmacist_id),
      pharmacyName: profile?.pharmacy_name ? String(profile.pharmacy_name) : undefined,
      pharmacistEmail: profile?.email ? String(profile.email) : undefined,
      pharmacistPhone: profile?.phone ? String(profile.phone) : undefined,
      items,
      totalItems: totalQuantity,
      lineCount: items.length,
      subtotalAmount: subtotal,
      totalDiscount: derivedDiscount,
      totalPrice: total,
      status: String(row.status) as Order['status'],
      createdAt: String(row.created_at ?? ''),
      updatedAt: row.updated_at == null ? undefined : String(row.updated_at),
      rejectionReason: row.rejection_reason == null ? undefined : String(row.rejection_reason),
      approvedAt: undefined,
      confirmedAt: row.confirmed_at == null ? undefined : String(row.confirmed_at),
      rejectedAt: row.rejected_at == null ? undefined : String(row.rejected_at),
      completedAt: row.completed_at == null ? undefined : String(row.completed_at),
      cancelledAt: row.cancelled_at == null ? undefined : String(row.cancelled_at),
      stockDeducted: row.stock_deducted_at != null,
      stockDeductedAt: row.stock_deducted_at == null ? undefined : String(row.stock_deducted_at),
      stockRestoredAt: row.stock_restored_at == null ? undefined : String(row.stock_restored_at),
    };
  }

  private mapOrderActionResult(
    data: unknown,
    expectedStatus: 'confirmed' | 'rejected' | 'completed' | 'cancelled',
  ): OrderActionResult {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Supabase did not return a valid order action result.');
    }
    const result = data as Record<string, unknown>;
    const orderIdValue = result.order_id ?? result.id;
    const orderId = typeof orderIdValue === 'string' ? orderIdValue.trim() : '';
    const status = result.status;
    if (!orderId) throw new Error('Supabase did not return a valid order ID.');
    if (status !== expectedStatus) throw new Error(`Unexpected order action status: ${String(status)}.`);
    const rejectionReasonValue = result.rejection_reason;
    const rejectionReason = expectedStatus === 'rejected' && typeof rejectionReasonValue === 'string'
      ? rejectionReasonValue.trim()
      : undefined;
    const confirmedAtValue = result.confirmed_at;
    const completedAtValue = result.completed_at;
    const confirmedAt = expectedStatus === 'confirmed' && typeof confirmedAtValue === 'string'
      ? confirmedAtValue
      : undefined;
    const completedAt = expectedStatus === 'completed' && typeof completedAtValue === 'string'
      ? completedAtValue
      : undefined;
    return {
      orderId,
      status: expectedStatus,
      ...(rejectionReason ? { rejectionReason } : {}),
      ...(confirmedAt ? { confirmedAt } : {}),
      ...(completedAt ? { completedAt } : {}),
    };
  }

  async getProductsByStore(storeId: string): Promise<Product[]> {
    const eligibility = await this.getDeliveryEligibility();
    if (eligibility.mode === 'filtered' && !eligibility.storeIds.has(storeId)) return [];

    const page = await this.getBestPriceOffers(0, undefined, 200);
    return page.products.filter((product) => product.sellerType === ProducerType.Store && product.sellerId === storeId);
  }

  async getProductsByManufacturer(manufacturerId: string): Promise<Product[]> {
    const eligibility = await this.getDeliveryEligibility();
    if (eligibility.mode === 'filtered' && !eligibility.manufacturerIds.has(manufacturerId)) return [];

    const page = await this.getBestPriceOffers(0, undefined, 200);
    return page.products.filter((product) => product.sellerType === ProducerType.Manufacturer && product.sellerId === manufacturerId);
  }

  async getProductById(productId: string): Promise<Product | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    let offset = 0;
    const limit = 200;
    while (true) {
      const { data, error } = await client.rpc('list_eligible_offers', {
        p_search: null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

      const rows = (data ?? []) as Record<string, unknown>[];
      const row = rows.find((candidate) => String(candidate.product_id ?? '') === productId);
      if (row) {
        const consumerPrice = Number(row.consumer_price ?? 0);
        const discount = Number(row.discount_percentage ?? 0);
        const pharmacyPrice = row.pharmacist_price == null
          ? calculatePharmacistPrice(consumerPrice, discount)
          : Number(row.pharmacist_price);
        return {
          id: productId,
          name: String(row.product_name ?? ''),
          description: row.description == null ? undefined : String(row.description),
          image: undefined,
          specialtyId: 'general',
          sellerType: String(row.provider_type) === 'manufacturer' ? ProducerType.Manufacturer : ProducerType.Store,
          sellerId: String(row.provider_id ?? ''),
          manufacturer: String(row.provider_name ?? '') || undefined,
          dosage: row.dosage == null ? undefined : String(row.dosage),
          packageSize: row.package_size == null ? undefined : String(row.package_size),
          variant: row.strength == null ? undefined : String(row.strength),
          form: undefined,
          consumerPrice,
          discountPercentage: discount,
          pharmacyPriceAfterDiscount: pharmacyPrice,
          stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
          isAvailable: true,
          activeIngredientIds: Array.isArray(row.active_ingredient_ids)
            ? row.active_ingredient_ids.map((id) => String(id))
            : [],
        };
      }

      if (rows.length < limit) return undefined;
      offset += limit;
    }
  }

  async addProviderProduct(providerType: ProducerType, providerId: string, input: ProductInput): Promise<Product> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const duplicate = await this.findProviderProductDuplicate(providerType, providerId, input.name, input.dosage);
    if (duplicate) throw new Error(`Duplicate product: ${duplicate.name} — ${duplicate.dosage ?? 'No dosage'} already exists for this provider`);
    const payload: Record<string, unknown> = {
      store_id: providerType === ProducerType.Store ? providerId : null,
      manufacturer_id: providerType === ProducerType.Manufacturer ? providerId : null,
      specialty_id: await this.resolveSpecialtyId(input.specialtyId),
      name: input.name.trim().replace(/\s+/g, ' '), description: input.description?.trim() || null,
      image_url: input.image?.trim() || null, dosage: input.dosage.trim().replace(/\s+/g, ' '),
      package_size: input.packageSize ?? null, variant: input.variant ?? null, expiry_date: input.expiryDate?.trim() || null,
      consumer_price: Number(input.consumerPrice), discount_percentage: Number(input.discountPercentage),
      stock_quantity: Number(input.stockQuantity), is_available: input.isAvailable,
    };
    const { data, error } = await client.from('provider_products').insert(payload).select('*').single();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return the created product.');
    return this.mapProduct(data);
  }

  async updateProviderProduct(productId: string, input: ProductInput): Promise<Product> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const current = await this.getProductById(productId);
    if (!current) throw new Error('Product not found');
    const duplicate = await this.findProviderProductDuplicate(current.sellerType, current.sellerId, input.name, input.dosage, productId);
    if (duplicate) throw new Error(`Duplicate product: ${duplicate.name} — ${duplicate.dosage ?? 'No dosage'} already exists for this provider`);
    const { data, error } = await client.from('provider_products').update({
      specialty_id: await this.resolveSpecialtyId(input.specialtyId), name: input.name.trim().replace(/\s+/g, ' '),
      description: input.description?.trim() || null, image_url: input.image?.trim() || null,
      dosage: input.dosage.trim().replace(/\s+/g, ' '), package_size: input.packageSize ?? null,
      variant: input.variant ?? null, expiry_date: input.expiryDate?.trim() || null,
      consumer_price: Number(input.consumerPrice), discount_percentage: Number(input.discountPercentage),
      stock_quantity: Number(input.stockQuantity), is_available: input.isAvailable,
    }).eq('id', productId).is('deleted_at', null).select('*').single();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return the updated product.');
    return this.mapProduct(data);
  }

  async setProviderProductStatus(productId: string, isAvailable: boolean): Promise<Product> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('provider_products').update({ is_available: isAvailable }).eq('id', productId).is('deleted_at', null).select('*').single();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return the updated product.');
    return this.mapProduct(data);
  }

  async softDeleteProviderProduct(productId: string): Promise<void> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { error } = await client.from('provider_products').update({ deleted_at: new Date().toISOString(), is_available: false }).eq('id', productId).is('deleted_at', null);
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
  }

  async findProviderProductDuplicate(providerType: ProducerType, providerId: string, name: string, dosage: string, excludeProductId?: string): Promise<Product | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    let query = client.from('provider_products').select('*').is('deleted_at', null).eq(providerType === ProducerType.Store ? 'store_id' : 'manufacturer_id', providerId);
    if (excludeProductId) query = query.neq('id', excludeProductId);
    const { data, error } = await query;
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    const normalizedName = name.trim().replace(/\s+/g, ' ').toLowerCase();
    const normalizedDosage = dosage.trim().replace(/\s+/g, '').replace(/milligrams?/gi, 'mg').replace(/grams?/gi, 'g').replace(/milliliters?/gi, 'ml').toLowerCase();
    const match = (data ?? []).find((row) => {
      const rowName = String(row.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
      const rowDosage = String(row.dosage ?? '').trim().replace(/\s+/g, '').replace(/milligrams?/gi, 'mg').replace(/grams?/gi, 'g').replace(/milliliters?/gi, 'ml').toLowerCase();
      return rowName === normalizedName && rowDosage === normalizedDosage;
    });
    return match ? this.mapProduct(match) : undefined;
  }

  async getStores(includeInactive = true): Promise<Store[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    if (!includeInactive) {
      const page = await this.getEligibleStorePage('', 0, 100);
      return page.stores;
    }

    const { data, error } = await client
      .from('providers')
      .select('*')
      .eq('provider_type', 'store')
      .is('deleted_at', null)
      .order('name', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return (data ?? []).map((row) => this.mapStore(row));
  }

  async getStoreById(storeId: string): Promise<Store | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const eligibility = await this.getDeliveryEligibility();

    if (eligibility.mode === 'filtered') {
      const page = await this.getEligibleStorePage('', 0, 100);
      return page.stores.find((store) => store.id === storeId);
    }

    const { data, error } = await client
      .from('providers')
      .select('*')
      .eq('id', storeId)
      .eq('provider_type', 'store')
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return data ? this.mapStore(data) : undefined;
  }

  async addStore(input: StoreInput): Promise<Store> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data: storeId, error } = await client.rpc('create_store_with_delivery_coverage', {
      provider: input,
      coverage: this.coveragePayload(input.deliveryCoverage ?? []),
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!storeId) throw new Error('Supabase did not return the created store.');
    const store = await this.getStoreById(String(storeId));
    if (!store) throw new Error('Created store could not be loaded.');
    return store;
  }

  async updateStore(storeId: string, input: StoreInput): Promise<Store> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data: updatedId, error } = await client.rpc('update_store_with_delivery_coverage', {
      target_store_id: storeId,
      provider: input,
      coverage: this.coveragePayload(input.deliveryCoverage ?? []),
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!updatedId) throw new Error('Supabase did not return the updated store.');
    const store = await this.getStoreById(String(updatedId));
    if (!store) throw new Error('Updated store could not be loaded.');
    return store;
  }

  async setStoreStatus(storeId: string, status: 'active' | 'inactive'): Promise<Store> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('stores').update({ status }).eq('id', storeId).is('deleted_at', null).select('*').single();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return the updated store.');
    return this.mapStore(data);
  }

  async getFactories(includeInactive = true): Promise<Factory[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    if (!includeInactive) {
      const eligibility = await this.getDeliveryEligibility();
      if (eligibility.mode === 'filtered') {
        const page = await this.getEligibleManufacturerPage('', 0, 100);
        return page.manufacturers;
      }
    }

    let query = client.from('providers').select('*').eq('provider_type', 'manufacturer').is('deleted_at', null).order('name');
    if (!includeInactive) query = query.eq('status', 'active');
    const { data, error } = await query;
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return (data ?? []).map((row) => this.mapFactory(row));
  }

  async getFactoryById(factoryId: string): Promise<Factory | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const eligibility = await this.getDeliveryEligibility();

    if (eligibility.mode === 'filtered') {
      const { data, error } = await client.rpc('list_eligible_providers');
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
      const raw = (data ?? []).find((row: unknown) => {
        const provider = row as Record<string, unknown>;
        return String(provider.id ?? '') === factoryId && String(provider.provider_type ?? '') === 'manufacturer';
      }) as Record<string, unknown> | undefined;
      return raw ? this.mapFactory(raw) : undefined;
    }

    const { data, error } = await client
      .from('providers')
      .select('*')
      .eq('id', factoryId)
      .eq('provider_type', 'manufacturer')
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return data ? this.mapFactory(data) : undefined;
  }

  async addFactory(input: ManufacturerInput): Promise<Factory> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data: manufacturerId, error } = await client.rpc('create_manufacturer_with_delivery_coverage', {
      provider: input,
      coverage: this.coveragePayload(input.deliveryCoverage ?? []),
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!manufacturerId) throw new Error('Supabase did not return the created manufacturer.');
    const factory = await this.getFactoryById(String(manufacturerId));
    if (!factory) throw new Error('Created manufacturer could not be loaded.');
    return factory;
  }

  async updateFactory(factoryId: string, input: ManufacturerInput): Promise<Factory> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data: updatedId, error } = await client.rpc('update_manufacturer_with_delivery_coverage', {
      target_manufacturer_id: factoryId,
      provider: input,
      coverage: this.coveragePayload(input.deliveryCoverage ?? []),
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!updatedId) throw new Error('Supabase did not return the updated manufacturer.');
    const factory = await this.getFactoryById(String(updatedId));
    if (!factory) throw new Error('Updated manufacturer could not be loaded.');
    return factory;
  }

  async setFactoryStatus(factoryId: string, status: 'active' | 'inactive'): Promise<Factory> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('manufacturers').update({ status }).eq('id', factoryId).is('deleted_at', null).select('*').single();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return the updated manufacturer.');
    return this.mapFactory(data);
  }

  private async resolveSpecialtyId(specialtyId: string): Promise<string> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (uuidPattern.test(specialtyId)) {
      const { data, error } = await client.from('specialties').select('id').eq('id', specialtyId).maybeSingle();
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
      if (data) return String(data.id);
    }

    const { data, error } = await client.from('specialties').select('id').eq('legacy_id', specialtyId).maybeSingle();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error(`Unknown specialty: ${specialtyId}. Run the specialty seed migration first.`);
    return String(data.id);
  }

  async getSpecialties(): Promise<Specialty[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('specialties').select('id, legacy_id, name, description, image_url, is_active').eq('is_active', true).order('name');
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: String(row.id), legacyId: row.legacy_id ? String(row.legacy_id) : undefined,
      name: String(row.name ?? ''), description: String(row.description ?? ''),
      image: String(row.image_url ?? ''), isActive: Boolean(row.is_active),
    }));
  }

  async getSpecialtyById(specialtyId: string): Promise<Specialty | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(specialtyId);
    const column = isUuid ? 'id' : 'legacy_id';
    const { data, error } = await client.from('specialties').select('id, legacy_id, name, description, image_url, is_active').eq(column, specialtyId).maybeSingle();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return data ? {
      id: String(data.id), legacyId: data.legacy_id ? String(data.legacy_id) : undefined,
      name: String(data.name ?? ''), description: String(data.description ?? ''),
      image: String(data.image_url ?? ''), isActive: Boolean(data.is_active),
    } : undefined;
  }

  async getAvailableProducts(): Promise<Product[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const [activeStores, activeManufacturers, eligibility, productResult] = await Promise.all([
      this.getStores(false),
      this.getFactories(false),
      this.getDeliveryEligibility(),
      client.from('provider_products').select('*').eq('is_available', true).gt('stock_quantity', 0).is('deleted_at', null).order('name'),
    ]);
    if (productResult.error) throw new Error(`${productResult.error.code ?? 'DB_ERROR'}: ${productResult.error.message}`);

    const storeIds = new Set(activeStores.map((store) => store.id));
    const manufacturerIds = new Set(activeManufacturers.map((manufacturer) => manufacturer.id));
    if (eligibility.mode === 'filtered') {
      for (const id of storeIds) if (!eligibility.storeIds.has(id)) storeIds.delete(id);
      for (const id of manufacturerIds) if (!eligibility.manufacturerIds.has(id)) manufacturerIds.delete(id);
    }

    return (productResult.data ?? [])
      .filter((row) => row.store_id ? storeIds.has(String(row.store_id)) : manufacturerIds.has(String(row.manufacturer_id)))
      .map((row) => this.mapProduct(row));
  }

  async getProductsBySpecialty(specialtyId: string): Promise<Product[]> {
    const specialty = await this.getSpecialtyById(specialtyId);
    if (!specialty) return [];
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const { data, error } = await client.from('provider_products').select('*').eq('specialty_id', specialty.id).is('deleted_at', null).order('name');
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const [activeStores, activeManufacturers, eligibility] = await Promise.all([
      this.getStores(false),
      this.getFactories(false),
      this.getDeliveryEligibility(),
    ]);
    const storeIds = new Set(activeStores.map((store) => store.id));
    const manufacturerIds = new Set(activeManufacturers.map((manufacturer) => manufacturer.id));
    if (eligibility.mode === 'filtered') {
      for (const id of storeIds) if (!eligibility.storeIds.has(id)) storeIds.delete(id);
      for (const id of manufacturerIds) if (!eligibility.manufacturerIds.has(id)) manufacturerIds.delete(id);
    }

    return (data ?? [])
      .filter((row) => row.store_id ? storeIds.has(String(row.store_id)) : manufacturerIds.has(String(row.manufacturer_id)))
      .map((row) => this.mapProduct(row));
  }

  async getAllOrdersAsync(): Promise<Order[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('orders').select('*, profiles:pharmacist_id(full_name, pharmacy_name, email, phone)').order('created_at', { ascending: false });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    const hydrated = await this.hydrateOrders((data ?? []) as unknown as Record<string, unknown>[]);
    return hydrated.map((row) => this.mapOrder(row));
  }

  async getOwnOrdersAsync(pharmacistId: string): Promise<Order[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client
      .from('orders')
      .select('*, profiles:pharmacist_id(full_name, pharmacy_name, email, phone)')
      .eq('pharmacist_id', pharmacistId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    const hydrated = await this.hydrateOrders((data ?? []) as unknown as Record<string, unknown>[]);
    return hydrated.map((row) => this.mapOrder(row)).filter((order) => order.pharmacistId === pharmacistId);
  }

  async getOrderByIdAsync(orderId: string): Promise<Order | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('orders').select('*, profiles:pharmacist_id(full_name, pharmacy_name, email, phone)').eq('id', orderId).maybeSingle();
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) return undefined;
    const hydrated = await this.hydrateOrders([data as unknown as Record<string, unknown>]);
    return hydrated[0] ? this.mapOrder(hydrated[0]) : undefined;
  }

  async createOrderAsync(items: OrderCreationItem[], requestKey: string, notes?: string): Promise<OrderCreationResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const normalizedKey = requestKey.trim();
    if (!normalizedKey) throw new Error('A request key is required.');
    if (items.length === 0) throw new Error('At least one order item is required.');

    const payload = items.map((item) => {
      const providerId = item.providerId?.trim();
      const productId = item.productId?.trim();
      if (!providerId || !productId) throw new Error('Cart item is missing provider or product identity.');
      if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new Error('Cart item quantity is invalid.');
      return { provider_id: providerId, product_id: productId, quantity: item.quantity };
    });

    const { data, error } = await client.rpc('create_order', {
      p_request_key: normalizedKey,
      p_items: payload,
      p_notes: notes?.trim() || null,
    });

    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data) throw new Error('Supabase did not return an order creation result.');

    const rawRow = Array.isArray(data) ? data[0] : data;
    if (!rawRow || typeof rawRow !== 'object') throw new Error('Supabase returned an invalid order creation result.');
    const row = rawRow as Record<string, unknown>;

    const orderId = String(row.id ?? '').trim();
    if (!orderId) throw new Error('Supabase did not return a valid order ID.');

    const subtotal = Number(row.subtotal ?? 0);
    const total = Number(row.total ?? subtotal);
    const distinctLines = new Set(payload.map((item) => `${item.provider_id}:${item.product_id}`));
    const totalQuantity = payload.reduce((sum, item) => sum + item.quantity, 0);

    const statusValue = String(row.status ?? 'pending');
    const status: OrderStatus = statusValue === 'confirmed'
      || statusValue === 'rejected'
      || statusValue === 'completed'
      || statusValue === 'cancelled'
      ? statusValue
      : 'pending';

    return {
      orderId,
      requestKey: String(row.request_key ?? normalizedKey),
      subtotalAmount: subtotal,
      totalAmount: total,
      discountAmount: Math.max(0, subtotal - total),
      totalQuantity,
      lineCount: distinctLines.size,
      status,
      createdAt: row.created_at == null ? undefined : String(row.created_at),
      updatedAt: row.updated_at == null ? undefined : String(row.updated_at),
      notes: row.notes == null ? undefined : String(row.notes),
    };
  }

  async approveOrderAsync(orderId: string): Promise<OrderActionResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.rpc('confirm_order', { p_order_id: orderId });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return this.mapOrderActionResult(data, 'confirmed');
  }

  async rejectOrderAsync(orderId: string, reason: string): Promise<OrderActionResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const trimmedReason = reason.trim();
    if (!trimmedReason) throw new Error('A rejection reason is required');
    if (trimmedReason.length > 2000) throw new Error('The rejection reason is too long');
    const { data, error } = await client.rpc('reject_order', {
      p_order_id: orderId,
      p_reason: trimmedReason,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return this.mapOrderActionResult(data, 'rejected');
  }

  async completeOrderAsync(orderId: string): Promise<OrderActionResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.rpc('complete_order', { p_order_id: orderId });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return this.mapOrderActionResult(data, 'completed');
  }

  async cancelOrderAsync(orderId: string): Promise<OrderActionResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    if (!orderId?.trim()) throw new Error('A valid order ID is required.');

    const { data, error } = await client.rpc('cancel_order', { p_order_id: orderId });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const raw = Array.isArray(data) ? data[0] : data;
    if (!raw || typeof raw !== 'object') throw new Error('Supabase did not return a cancelled order result.');
    const row = raw as Record<string, unknown>;

    return {
      orderId: String(row.id ?? orderId),
      status: 'cancelled',
    };
  }

  private coveragePayload(coverage: DeliveryCoverage[]) {
    return coverage.map((item) => ({ governorate_id: item.governorateId, city_id: item.cityId ?? null, area_id: item.areaId ?? null }));
  }

  async getStoreDeliveryCoverage(storeId: string): Promise<DeliveryCoverage[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('provider_delivery_areas').select('governorate_id,city_id,area_id').eq('provider_id', storeId);
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return this.mapCoverageRows(data ?? []);
  }

  async getManufacturerDeliveryCoverage(manufacturerId: string): Promise<DeliveryCoverage[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.from('provider_delivery_areas').select('governorate_id,city_id,area_id').eq('provider_id', manufacturerId);
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    return this.mapCoverageRows(data ?? []);
  }

  private async mapCoverageRows(rows: Array<Record<string, unknown>>): Promise<DeliveryCoverage[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const governorateIds = [...new Set(rows.map((row) => String(row.governorate_id)).filter(Boolean))];
    const cityIds = [...new Set(rows.map((row) => row.city_id ? String(row.city_id) : '').filter(Boolean))];
    const areaIds = [...new Set(rows.map((row) => row.area_id ? String(row.area_id) : '').filter(Boolean))];
    const governorates = governorateIds.length ? await client.from('egypt_governorates').select('id,name_ar,name_en').in('id', governorateIds) : { data: [], error: null };
    const cities = cityIds.length ? await client.from('egypt_cities').select('id,name_ar,name_en').in('id', cityIds) : { data: [], error: null };
    const areas = areaIds.length ? await client.from('egypt_areas').select('id,name_ar,name_en').in('id', areaIds) : { data: [], error: null };
    if (governorates.error || cities.error || areas.error) throw new Error('Unable to load delivery coverage location names.');
    const governorateMap = new Map((governorates.data ?? []).map((row: Record<string, unknown>) => [String(row.id), row]));
    const cityMap = new Map((cities.data ?? []).map((row: Record<string, unknown>) => [String(row.id), row]));
    const areaMap = new Map((areas.data ?? []).map((row: Record<string, unknown>) => [String(row.id), row]));
    return rows.map((row) => {
      const governorate = governorateMap.get(String(row.governorate_id));
      const city = row.city_id ? cityMap.get(String(row.city_id)) : undefined;
      const area = row.area_id ? areaMap.get(String(row.area_id)) : undefined;
      return {
        governorateId: String(row.governorate_id), cityId: row.city_id ? String(row.city_id) : undefined,
        areaId: row.area_id ? String(row.area_id) : undefined,
        governorateNameAr: governorate ? String(governorate.name_ar ?? governorate.name_en ?? '') : undefined,
        governorateNameEn: governorate ? String(governorate.name_en ?? governorate.name_ar ?? '') : undefined,
        cityNameAr: city ? String(city.name_ar ?? city.name_en ?? '') : undefined,
        cityNameEn: city ? String(city.name_en ?? city.name_ar ?? '') : undefined,
        areaNameAr: area ? String(area.name_ar ?? area.name_en ?? '') : undefined,
        areaNameEn: area ? String(area.name_en ?? area.name_ar ?? '') : undefined,
      };
    });
  }

  async getAdminProductOverview(
    offset: number,
    filters: AdminProductOverviewFilters,
    pageSize = 25,
  ): Promise<AdminProductOverviewPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);

    let productQuery = client
      .from('products')
      .select('id,name,arabic_name,dosage,package_size,category,barcode,strength,uses,image_url', { count: 'exact' });

    const search = filters.search?.trim().replace(/[,()]/g, ' ').trim();
    if (search) {
      const escaped = search.replace(/([%_])/g, '\\$1');
      productQuery = productQuery.or(
        `name.ilike.%${escaped}%,arabic_name.ilike.%${escaped}%,dosage.ilike.%${escaped}%,barcode.ilike.%${escaped}%,category.ilike.%${escaped}%`,
      );
    }
    if (filters.category && filters.category !== 'all') {
      productQuery = productQuery.eq('category', filters.category);
    }

    productQuery = productQuery
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(safeOffset, safeOffset + limit - 1);

    const [productResult, providerResult, categoryResult] = await Promise.all([
      productQuery,
      client.from('providers').select('id,provider_type,name,image_url,status,deleted_at'),
      client.from('products').select('category').not('category', 'is', null).limit(1000),
    ]);

    if (productResult.error) throw new Error(`${productResult.error.code ?? 'DB_ERROR'}: ${productResult.error.message}`);
    if (providerResult.error) throw new Error(`${providerResult.error.code ?? 'DB_ERROR'}: ${providerResult.error.message}`);
    if (categoryResult.error) throw new Error(`${categoryResult.error.code ?? 'DB_ERROR'}: ${categoryResult.error.message}`);

    const providers = providerResult.data ?? [];
    const catalog = productResult.data ?? [];
    const categoryNames = new Set<string>();
    for (const row of categoryResult.data ?? []) {
      if (row.category) categoryNames.add(String(row.category));
    }

    const categories: Specialty[] = Array.from(categoryNames).sort((left, right) => left.localeCompare(right)).map((category) => ({
      id: category,
      name: category,
      description: '',
      image: '',
      isActive: true,
    }));

    const storeNames: Record<string, string> = {};
    const manufacturerNames: Record<string, string> = {};
    for (const provider of providers) {
      const id = String(provider.id);
      if (provider.provider_type === 'store') storeNames[id] = String(provider.name ?? 'Unknown store');
      if (provider.provider_type === 'manufacturer') manufacturerNames[id] = String(provider.name ?? 'Unknown manufacturer');
    }

    const productIds = catalog.map((row) => String(row.id));
    let offerQuery = client
      .from('product_offers')
      .select('provider_id,product_id,consumer_price,discount_percentage,pharmacist_price,stock_quantity,is_available')
      .in('product_id', productIds);

    if (filters.providerType && filters.providerType !== 'all') {
      const providerIds = providers
        .filter((provider) => provider.provider_type === filters.providerType && provider.deleted_at == null)
        .map((provider) => String(provider.id));
      offerQuery = providerIds.length > 0
        ? offerQuery.in('provider_id', providerIds)
        : offerQuery.in('provider_id', ['00000000-0000-0000-0000-000000000000']);
    }

    if (filters.availability === 'active') offerQuery = offerQuery.eq('is_available', true);
    if (filters.availability === 'inactive') offerQuery = offerQuery.eq('is_available', false);

    if (filters.stock === 'available') {
      offerQuery = offerQuery.gt('stock_quantity', 0).eq('is_available', true);
    } else if (filters.stock === 'low_stock') {
      offerQuery = offerQuery.gt('stock_quantity', 0).lte('stock_quantity', 5).eq('is_available', true);
    } else if (filters.stock === 'out_of_stock') {
      offerQuery = offerQuery.lte('stock_quantity', 0);
    }

    const offerResult = productIds.length > 0
      ? await offerQuery.order('provider_id', { ascending: true }).order('product_id', { ascending: true })
      : { data: [], error: null };

    if (offerResult.error) throw new Error(`${offerResult.error.code ?? 'DB_ERROR'}: ${offerResult.error.message}`);

    const offerRows = offerResult.data ?? [];
    const hasOfferFilters = Boolean(
      (filters.providerType && filters.providerType !== 'all')
      || (filters.stock && filters.stock !== 'all')
      || (filters.availability && filters.availability !== 'all'),
    );

    const mapped: Product[] = [];
    for (const catalogProduct of catalog) {
      const productId = String(catalogProduct.id);
      const offers = offerRows.filter((offer) => String(offer.product_id) === productId);
      const category = catalogProduct.category ? String(catalogProduct.category) : 'general';

      if (offers.length === 0) {
        if (!hasOfferFilters) {
          mapped.push({
            id: productId,
            name: String(catalogProduct.name ?? ''),
            arabicName: catalogProduct.arabic_name == null ? undefined : String(catalogProduct.arabic_name),
            strength: catalogProduct.strength == null ? undefined : String(catalogProduct.strength),
            uses: catalogProduct.uses == null ? undefined : String(catalogProduct.uses),
            image: catalogProduct.image_url == null ? undefined : String(catalogProduct.image_url),
            specialtyId: category,
            sellerType: ProducerType.Store,
            sellerId: '',
            barcode: catalogProduct.barcode ? String(catalogProduct.barcode) : undefined,
            dosage: catalogProduct.dosage ? String(catalogProduct.dosage) : undefined,
            packageSize: catalogProduct.package_size ? String(catalogProduct.package_size) : undefined,
            consumerPrice: 0,
            discountPercentage: 0,
            pharmacyPriceAfterDiscount: 0,
            stockQuantity: null,
            isAvailable: false,
          });
        }
        continue;
      }

      for (const offer of offers) {
        const providerId = String(offer.provider_id);
        const provider = providers.find((row) => String(row.id) === providerId);
        if (!provider) continue;
        mapped.push({
          id: productId,
          name: String(catalogProduct.name ?? ''),
          specialtyId: category,
          sellerType: provider.provider_type === 'store' ? ProducerType.Store : ProducerType.Manufacturer,
          sellerId: providerId,
          barcode: catalogProduct.barcode ? String(catalogProduct.barcode) : undefined,
          dosage: catalogProduct.dosage ? String(catalogProduct.dosage) : undefined,
          packageSize: catalogProduct.package_size ? String(catalogProduct.package_size) : undefined,
          consumerPrice: Number(offer.consumer_price ?? 0),
          discountPercentage: Number(offer.discount_percentage ?? 0),
          pharmacyPriceAfterDiscount: offer.pharmacist_price == null ? 0 : Number(offer.pharmacist_price),
          stockQuantity: offer.stock_quantity == null ? null : Number(offer.stock_quantity),
          isAvailable: Boolean(offer.is_available),
        });
      }
    }

    if (filters.sortMode === 'priceAsc') mapped.sort((left, right) => left.pharmacyPriceAfterDiscount - right.pharmacyPriceAfterDiscount);
    if (filters.sortMode === 'priceDesc') mapped.sort((left, right) => right.pharmacyPriceAfterDiscount - left.pharmacyPriceAfterDiscount);
    if (filters.sortMode === 'discount') mapped.sort((left, right) => right.discountPercentage - left.discountPercentage);
    if (filters.sortMode === 'stockAsc') mapped.sort((left, right) => (left.stockQuantity ?? Number.MAX_SAFE_INTEGER) - (right.stockQuantity ?? Number.MAX_SAFE_INTEGER));
    if (filters.sortMode === 'stockDesc') mapped.sort((left, right) => (right.stockQuantity ?? Number.MAX_SAFE_INTEGER) - (left.stockQuantity ?? Number.MAX_SAFE_INTEGER));

    const total = productResult.count ?? safeOffset + catalog.length;
    return {
      products: mapped,
      categories,
      storeNames,
      manufacturerNames,
      nextOffset: safeOffset + catalog.length,
      hasMore: safeOffset + catalog.length < total,
    };
  }

  async getBestPriceOffers(offset: number, search?: string, pageSize = 25): Promise<BestPriceOfferPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 200));
    const safeOffset = Math.max(0, offset);
    const normalizedSearch = search?.trim() || null;
    const { data, error } = await client.rpc('list_eligible_offers', {
      p_search: normalizedSearch,
      p_limit: limit,
      p_offset: safeOffset,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const products: Product[] = (data ?? []).map((row: unknown) => {
      const raw = row as Record<string, unknown>;
      const consumerPrice = Number(raw.consumer_price ?? 0);
      const discount = Number(raw.discount_percentage ?? 0);
      const pharmacyPrice = raw.pharmacist_price == null ? calculatePharmacistPrice(consumerPrice, discount) : Number(raw.pharmacist_price);
      const activeIngredientIds = Array.isArray(raw.active_ingredient_ids)
        ? raw.active_ingredient_ids.map((value) => String(value))
        : [];
      return {
        id: String(raw.product_id),
        name: String(raw.product_name ?? ''),
        description: raw.description == null ? undefined : String(raw.description),
        image: undefined,
        specialtyId: 'general',
        sellerType: String(raw.provider_type) === 'manufacturer' ? ProducerType.Manufacturer : ProducerType.Store,
        sellerId: String(raw.provider_id),
        manufacturer: String(raw.provider_name ?? '') || undefined,
        barcode: undefined,
        dosage: raw.dosage == null ? undefined : String(raw.dosage),
        packageSize: raw.package_size == null ? undefined : String(raw.package_size),
        variant: raw.strength == null ? undefined : String(raw.strength),
        form: undefined,
        consumerPrice,
        discountPercentage: discount,
        pharmacyPriceAfterDiscount: pharmacyPrice,
        stockQuantity: raw.stock_quantity == null ? null : Number(raw.stock_quantity),
        isAvailable: true,
        activeIngredientIds,
      } as Product;
    }).sort((left: Product, right: Product) => right.discountPercentage - left.discountPercentage
      || left.name.localeCompare(right.name)
      || left.sellerId.localeCompare(right.sellerId)
      || left.id.localeCompare(right.id));

    return {
      products,
      nextOffset: safeOffset + products.length,
      hasMore: products.length === limit,
    };
  }

  async searchCatalogProducts(search: string, offset = 0, pageSize = 25): Promise<CatalogSearchPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const { data, error } = await client.rpc('search_catalog_products', {
      p_search: search.trim() || null,
      p_limit: limit + 1,
      p_offset: safeOffset,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const products: CatalogSearchProduct[] = pageRows.map((row) => {
      const rawOffers = Array.isArray(row.available_offers) ? row.available_offers : [];
      const availableOffers: CatalogOfferSummary[] = rawOffers.map((rawOffer) => {
        const offer = rawOffer as Record<string, unknown>;
        const consumerPrice = Number(offer.consumer_price ?? 0);
        const discountPercentage = Number(offer.discount_percentage ?? 0);
        const pharmacistPrice = offer.pharmacist_price == null
          ? calculatePharmacistPrice(consumerPrice, discountPercentage)
          : Number(offer.pharmacist_price);
        return {
          providerId: String(offer.provider_id ?? ''),
          providerName: String(offer.provider_name ?? ''),
          providerType: String(offer.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
          consumerPrice,
          discountPercentage,
          pharmacistPrice,
          stockQuantity: offer.stock_quantity == null ? null : Number(offer.stock_quantity),
          isAvailable: Boolean(offer.is_available),
        };
      });
      return {
        id: String(row.id),
        name: String(row.name ?? ''),
        arabicName: row.arabic_name == null ? undefined : String(row.arabic_name),
        description: row.description == null ? undefined : String(row.description),
        dosage: row.dosage == null ? undefined : String(row.dosage),
        strength: row.strength == null ? undefined : String(row.strength),
        packageSize: row.package_size == null ? undefined : String(row.package_size),
        barcode: row.barcode == null ? undefined : String(row.barcode),
        uses: row.uses == null ? undefined : String(row.uses),
        certification: row.certification == null ? undefined : String(row.certification),
        category: row.category == null ? undefined : String(row.category),
        activeIngredientIds: Array.isArray(row.active_ingredient_ids) ? row.active_ingredient_ids.map((id) => String(id)) : [],
        activeIngredientNames: Array.isArray(row.active_ingredient_names) ? row.active_ingredient_names.map((name) => String(name)) : [],
        availableOfferCount: Number(row.available_offer_count ?? availableOffers.length),
        availableOffers,
      };
    });

    return { products, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  async searchEligibleOffers(search: string, offset = 0, pageSize = 25): Promise<SearchOfferPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const normalizedSearch = search.trim() || null;

    const newRpcResult = await client.rpc('search_eligible_offers', {
      p_search: normalizedSearch,
      p_limit: limit + 1,
      p_offset: safeOffset,
    });

    let data: unknown[] | null = newRpcResult.data;
    let error = newRpcResult.error;

    if (error) {
      const code = String(error.code ?? '').toUpperCase();
      const errorWithContext = error as typeof error & { details?: unknown; hint?: unknown };
      const errorContext = [error.message, errorWithContext.details, errorWithContext.hint]
        .filter((value) => value != null)
        .map((value) => String(value).toLowerCase())
        .join(' ');
      const rpcMissing = (code === 'PGRST202' || code === '42883')
        && errorContext.includes('search_eligible_offers');

      if (rpcMissing) {
        const legacyResult = await client.rpc('list_eligible_offers', {
          p_search: normalizedSearch,
          p_limit: limit + 1,
          p_offset: safeOffset,
        });
        data = legacyResult.data as unknown[] | null;
        error = legacyResult.error;
      }
    }

    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const offers: SearchOffer[] = pageRows.map((row) => {
      const consumerPrice = Number(row.consumer_price ?? 0);
      const discountPercentage = Number(row.discount_percentage ?? 0);
      const pharmacistPrice = row.pharmacist_price == null
        ? calculatePharmacistPrice(consumerPrice, discountPercentage)
        : Number(row.pharmacist_price);
      return {
        providerId: String(row.provider_id ?? ''),
        providerName: String(row.provider_name ?? ''),
        providerType: String(row.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
        productId: String(row.product_id ?? ''),
        productName: String(row.product_name ?? ''),
        arabicName: row.arabic_name == null ? undefined : String(row.arabic_name),
        strength: row.strength == null ? undefined : String(row.strength),
        dosage: row.dosage == null ? undefined : String(row.dosage),
        packageSize: row.package_size == null ? undefined : String(row.package_size),
        barcode: row.barcode == null ? undefined : String(row.barcode),
        description: row.description == null ? undefined : String(row.description),
        uses: row.uses == null ? undefined : String(row.uses),
        certification: row.certification == null ? undefined : String(row.certification),
        category: row.category == null ? undefined : String(row.category),
        activeIngredientIds: Array.isArray(row.active_ingredient_ids) ? row.active_ingredient_ids.map((id) => String(id)) : [],
        activeIngredientNames: Array.isArray(row.active_ingredient_names) ? row.active_ingredient_names.map((name) => String(name)) : [],
        consumerPrice,
        discountPercentage,
        pharmacistPrice,
        stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
        isAvailable: Boolean(row.is_available),
      };
    });

    return { offers, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  async searchProductAlternatives(sourceProductId: string, offset = 0, pageSize = 25): Promise<AlternativeSearchPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const { data, error } = await client.rpc('search_product_alternatives', {
      p_source_product_id: sourceProductId,
      p_limit: limit + 1,
      p_offset: safeOffset,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const products: AlternativeSearchProduct[] = pageRows.map((row) => {
      const rawOffers = Array.isArray(row.available_offers) ? row.available_offers : [];
      const availableOffers: CatalogOfferSummary[] = rawOffers.map((rawOffer) => {
        const offer = rawOffer as Record<string, unknown>;
        const consumerPrice = Number(offer.consumer_price ?? 0);
        const discountPercentage = Number(offer.discount_percentage ?? 0);
        const pharmacistPrice = offer.pharmacist_price == null
          ? calculatePharmacistPrice(consumerPrice, discountPercentage)
          : Number(offer.pharmacist_price);
        return {
          providerId: String(offer.provider_id ?? ''),
          providerName: String(offer.provider_name ?? ''),
          providerType: String(offer.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
          consumerPrice,
          discountPercentage,
          pharmacistPrice,
          stockQuantity: offer.stock_quantity == null ? null : Number(offer.stock_quantity),
          isAvailable: Boolean(offer.is_available),
        };
      });
      return {
        matchLevel: 1,
        id: String(row.id),
        name: String(row.name ?? ''),
        arabicName: row.arabic_name == null ? undefined : String(row.arabic_name),
        description: row.description == null ? undefined : String(row.description),
        dosage: row.dosage == null ? undefined : String(row.dosage),
        strength: row.strength == null ? undefined : String(row.strength),
        packageSize: row.package_size == null ? undefined : String(row.package_size),
        barcode: row.barcode == null ? undefined : String(row.barcode),
        uses: row.uses == null ? undefined : String(row.uses),
        certification: row.certification == null ? undefined : String(row.certification),
        category: row.category == null ? undefined : String(row.category),
        activeIngredientIds: Array.isArray(row.active_ingredient_ids) ? row.active_ingredient_ids.map((id) => String(id)) : [],
        activeIngredientNames: Array.isArray(row.active_ingredient_names) ? row.active_ingredient_names.map((name) => String(name)) : [],
        availableOfferCount: Number(row.available_offer_count ?? availableOffers.length),
        availableOffers,
      };
    });

    return { products, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  async getProductCategories(): Promise<Specialty[]> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const { data, error } = await client.rpc('list_product_categories');
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    return (data ?? [])
      .map((row: unknown) => {
        const raw = row as Record<string, unknown>;
        const category = String(raw.category ?? '').trim();
        return category
          ? { id: category, name: category, description: '', image: '', isActive: true }
          : null;
      })
      .filter((category: Specialty | null): category is Specialty => category !== null);
  }

  async getCategoryOffers(category: string, offset = 0, pageSize = 25): Promise<SearchOfferPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const { data, error } = await client.rpc('list_category_eligible_offers', {
      p_category: category,
      p_limit: limit + 1,
      p_offset: safeOffset,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const offers: SearchOffer[] = pageRows.map((row) => {
      const consumerPrice = Number(row.consumer_price ?? 0);
      const discountPercentage = Number(row.discount_percentage ?? 0);
      const pharmacistPrice = row.pharmacist_price == null
        ? calculatePharmacistPrice(consumerPrice, discountPercentage)
        : Number(row.pharmacist_price);
      return {
        providerId: String(row.provider_id ?? ''),
        providerName: String(row.provider_name ?? ''),
        providerType: String(row.provider_type) === 'manufacturer' ? 'manufacturer' : 'store',
        productId: String(row.product_id ?? ''),
        productName: String(row.product_name ?? ''),
        arabicName: row.arabic_name == null ? undefined : String(row.arabic_name),
        strength: row.strength == null ? undefined : String(row.strength),
        dosage: row.dosage == null ? undefined : String(row.dosage),
        packageSize: row.package_size == null ? undefined : String(row.package_size),
        barcode: row.barcode == null ? undefined : String(row.barcode),
        description: row.description == null ? undefined : String(row.description),
        uses: row.uses == null ? undefined : String(row.uses),
        certification: row.certification == null ? undefined : String(row.certification),
        category: row.category == null ? undefined : String(row.category),
        activeIngredientIds: Array.isArray(row.active_ingredient_ids) ? row.active_ingredient_ids.map((id) => String(id)) : [],
        activeIngredientNames: Array.isArray(row.active_ingredient_names) ? row.active_ingredient_names.map((name) => String(name)) : [],
        consumerPrice,
        discountPercentage,
        pharmacistPrice,
        stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
        isAvailable: Boolean(row.is_available),
      };
    });

    return { offers, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  private async hydrateOrders(rows: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
    if (rows.length === 0) return [];

    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const orderIds = Array.from(new Set(rows.map((row) => String(row.id)).filter(Boolean)));
    if (orderIds.length === 0) return rows;

    const { data: itemRows, error: itemError } = await client
      .from('order_items')
      .select('order_id,provider_id,product_id,quantity,product_name_snapshot,provider_name_snapshot,strength_snapshot,dosage_snapshot,package_size_snapshot,consumer_price_snapshot,discount_percentage_snapshot,pharmacist_price_snapshot,line_total')
      .in('order_id', orderIds)
      .order('provider_id', { ascending: true })
      .order('product_id', { ascending: true });

    if (itemError) throw new Error(`${itemError.code ?? 'DB_ERROR'}: ${itemError.message}`);

    const providerIds = Array.from(new Set((itemRows ?? []).map((item) => String(item.provider_id)).filter(Boolean)));
    const providerMap = new Map<string, Record<string, unknown>>();

    if (providerIds.length > 0) {
      const { data: providerRows, error: providerError } = await client
        .from('providers')
        .select('id,name,provider_type,status,deleted_at')
        .in('id', providerIds);

      if (!providerError) {
        for (const provider of providerRows ?? []) {
          providerMap.set(String(provider.id), provider as unknown as Record<string, unknown>);
        }
      }
    }

    const itemsByOrder = new Map<string, Record<string, unknown>[]>();
    for (const rawItem of itemRows ?? []) {
      const item = rawItem as Record<string, unknown>;
      const orderId = String(item.order_id);
      const existing = itemsByOrder.get(orderId) ?? [];
      existing.push(item);
      itemsByOrder.set(orderId, existing);
    }

    return rows.map((order) => {
      const orderId = String(order.id);
      const groupsByProvider = new Map<string, Record<string, unknown>>();

      for (const item of itemsByOrder.get(orderId) ?? []) {
        const providerId = String(item.provider_id);
        let group = groupsByProvider.get(providerId);
        if (!group) {
          const provider = providerMap.get(providerId);
          group = {
            store_id: provider?.provider_type === 'manufacturer' ? undefined : providerId,
            manufacturer_id: provider?.provider_type === 'manufacturer' ? providerId : undefined,
            provider_name: String(item.provider_name_snapshot ?? provider?.name ?? 'Unknown provider'),
            provider_type: provider?.provider_type === 'manufacturer' ? 'manufacturer' : 'store',
            minimum_order_value_snapshot: 0,
            order_items: [] as Record<string, unknown>[],
          };
          groupsByProvider.set(providerId, group);
        }

        const itemRowsForGroup = group.order_items as Record<string, unknown>[];
        itemRowsForGroup.push({
          product_id: item.product_id,
          product_name: item.product_name_snapshot,
          dosage: item.dosage_snapshot,
          package_size: item.package_size_snapshot,
          variant: item.strength_snapshot,
          final_unit_price: item.pharmacist_price_snapshot,
          discount_percentage: item.discount_percentage_snapshot,
          quantity: item.quantity,
          line_subtotal_after_discount: item.line_total,
          consumer_unit_price: item.consumer_price_snapshot,
        });
      }

      return {
        ...order,
        order_provider_groups: Array.from(groupsByProvider.values()),
      };
    });
  }

  async getEligibleStorePage(search: string, offset = 0, pageSize = 25): Promise<StorePage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const { data, error } = await client.rpc('list_eligible_stores', {
      p_search: search.trim() || null,
      p_limit: limit +  1,
      p_offset: safeOffset,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    const rows = (data ?? []) as Record<string, unknown>[];
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const stores = pageRows.map((row) => this.mapStore(row));

    return { stores, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  async getEligibleManufacturerPage(search: string, offset = 0, pageSize = 25): Promise<ManufacturerPage> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const limit = Math.max(1, Math.min(pageSize, 100));
    const safeOffset = Math.max(0, offset);
    const normalizedSearch = search.trim().toLowerCase().replace(/\s+/g, ' ');

    const newRpcResult = await client.rpc('list_eligible_manufacturers', {
      p_search: search.trim() || null,
      p_limit: limit +  1,
      p_offset: safeOffset,
    });

    let data: unknown[] | null = newRpcResult.data as unknown[] | null;
    let error = newRpcResult.error;

    if (error) {
      const code = String(error.code ?? '').toUpperCase();
      const errorWithContext = error as typeof error & { details?: unknown; hint?: unknown };
      const errorContext = [error.message, errorWithContext.details, errorWithContext.hint]
        .filter((value) => value != null)
        .map((value) => String(value).toLowerCase())
        .join(' ');
      const rpcMissing = (code === 'PGRST202' || code === '42883')
        && errorContext.includes('list_eligible_manufacturers');

      if (rpcMissing) {
        const eligibility = await this.getDeliveryEligibility();
        if (eligibility.mode === 'admin') {
          const fallbackResult = await client
            .from('providers')
            .select('*')
            .eq('provider_type', 'manufacturer')
            .eq('status', 'active')
            .is('deleted_at', null)
            .order('name', { ascending: true })
            .order('id', { ascending: true });
          data = fallbackResult.data as unknown[] | null;
          error = fallbackResult.error;
        } else {
          const fallbackResult = await client.rpc('list_eligible_providers');
          data = (fallbackResult.data as unknown[] | null)?.filter((raw) => {
            const row = raw as Record<string, unknown>;
                       return String(row.provider_type ?? '') === 'manufacturer';
          }) ?? [];
          error = fallbackResult.error;
        }
      }
    }

    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

    let rows = (data ?? []) as Record<string, unknown>[];
    if (normalizedSearch) {
      rows = rows.filter((row) => String(row.name ?? '').toLowerCase().replace(/\s+/g, ' ').includes(normalizedSearch));
    }
    rows = [...rows].sort((left, right) =>
      String(left.name ?? '').localeCompare(String(right.name ?? ''))
      || String(left.id ?? '').localeCompare(String(right.id ?? '')));

    const hasMore = rows.length > safeOffset + limit;
    const pageRows = rows.slice(safeOffset, safeOffset + limit);
    const manufacturers: Factory[] = pageRows.map((row) => this.mapFactory(row));

    return { manufacturers, nextOffset: safeOffset + pageRows.length, hasMore };
  }

  async getOfferByProviderProduct(providerId: string, productId: string): Promise<Product | undefined> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    let offset = 0;
    const limit = 200;
    while (true) {
      const { data, error } = await client.rpc('list_eligible_offers', {
        p_search: null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);

      const rows = (data ?? []) as Record<string, unknown>[];
      const row = rows.find((candidate) =>
        String(candidate.provider_id ?? '') === providerId
        && String(candidate.product_id ?? '') === productId);

      if (row) {
        const consumerPrice = Number(row.consumer_price ?? 0);
        const discount = Number(row.discount_percentage ?? 0);
        const pharmacyPrice = row.pharmacist_price == null
          ? calculatePharmacistPrice(consumerPrice, discount)
          : Number(row.pharmacist_price);
        return {
          id: productId,
          name: String(row.product_name ?? ''),
          description: row.description == null ? undefined : String(row.description),
          image: undefined,
          specialtyId: 'general',
          sellerType: String(row.provider_type) === 'manufacturer' ? ProducerType.Manufacturer : ProducerType.Store,
          sellerId: providerId,
          manufacturer: String(row.provider_name ?? '') || undefined,
          dosage: row.dosage == null ? undefined : String(row.dosage),
          packageSize: row.package_size == null ? undefined : String(row.package_size),
          variant: row.strength == null ? undefined : String(row.strength),
          form: undefined,
          consumerPrice,
          discountPercentage: discount,
          pharmacyPriceAfterDiscount: pharmacyPrice,
          stockQuantity: row.stock_quantity == null ? null : Number(row.stock_quantity),
          isAvailable: true,
          activeIngredientIds: Array.isArray(row.active_ingredient_ids)
            ? row.active_ingredient_ids.map((id) => String(id))
            : [],
        };
      }

      if (rows.length < limit) return undefined;
      offset += limit;
    }
  }

  async bulkUpsertProviderOffers(providerId: string, offers: BulkOfferImportRow[]): Promise<BulkOfferImportResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    const payload = offers.map((offer) => ({
      product_id: offer.productId,
      consumer_price: offer.consumerPrice,
      discount_percentage: offer.discountPercentage,
      stock_quantity: offer.stockQuantity,
    }));
    const { data, error } = await client.rpc('bulk_upsert_provider_offers', {
      p_provider_id: providerId,
      p_offers: payload,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data || typeof data !== 'object') throw new Error('Supabase did not return a bulk import result.');
    const result = data as Record<string, unknown>;
    return {
      inserted: Number(result.inserted ?? 0),
      updated: Number(result.updated ?? 0),
      deleted: Number(result.deleted ?? 0),
      retained: Number(result.retained ?? 0),
      unavailable: Number(result.unavailable ?? 0),
      unchanged: Number(result.unchanged ?? 0),
      rejected: Number(result.rejected ?? 0),
    };
  }

  async bulkReplaceProviderOffers(providerId: string, offers: BulkOfferImportRow[]): Promise<BulkOfferImportResult> {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');
    if (offers.length === 0) throw new Error('p_offers must contain at least one offer; use upsert to leave absent offers unchanged');
    const payload = offers.map((offer) => ({
      product_id: offer.productId,
      consumer_price: offer.consumerPrice,
      discount_percentage: offer.discountPercentage,
      stock_quantity: offer.stockQuantity,
    }));
    const { data, error } = await client.rpc('bulk_replace_provider_offers', {
      p_provider_id: providerId,
      p_offers: payload,
    });
    if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    if (!data || typeof data !== 'object') throw new Error('Supabase did not return a bulk import result.');
    const result = data as Record<string, unknown>;
    return {
      inserted: Number(result.inserted ?? 0),
      updated: Number(result.updated ?? 0),
      deleted: Number(result.deleted ?? 0),
      retained: Number(result.retained ?? 0),
      unavailable: Number(result.unavailable ?? 0),
      unchanged: Number(result.unchanged ?? 0),
      rejected: Number(result.rejected ?? 0),
    };
  }
}

export const supabaseProviderDatabase = new SupabaseProviderDatabase();
