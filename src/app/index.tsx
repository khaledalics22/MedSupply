import { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, ToastAndroid, View, TouchableOpacity, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import NavBar, { Tab } from './components/nav_bar';
import CartLayout from './layouts/cart_layout';
import CheckoutLayout from './layouts/checkout_layout';
import FactoryDetailLayout from './layouts/factory_detail_layout';
import Home from './layouts/home_layout';
import ItemDetailLayout from './layouts/item_detail_layout';
import NotificationsLayout from './layouts/notifications_layout';
import OrdersLayout from './layouts/orders_layout';
import ProductDetailLayout from './layouts/product_detail_layout';
import ProfileLayout from './layouts/profile_layout';
import Search from './layouts/search_layout';
import type { SearchMode } from './layouts/search_layout/unified_search';
import StoreDetailLayout from './layouts/store_detail_layout';
import BestPricesLayout from './layouts/best_prices_layout';
import SpecialtyLayout from './layouts/specialty_layout';
import SpecialtyDetailLayout from './layouts/specialty_detail_layout';
import ManufacturersLayout from './layouts/manufacturers_layout';
import StoresLayout from './layouts/stores_layout';
import BeautyProductsLayout from './layouts/beauty_products_layout';
import { AppStateProvider, useAppState } from './state/app_state';
import { AuthStateProvider, useAuthState } from './state/auth_state';
import styles from './styles/index.styles';
import AuthLayout from './layouts/auth_layout';
import AdminLayout from './layouts/admin_layout';
import ManufacturerManagementLayout from './layouts/manufacturer_management_layout';
import ManufacturerFormLayout from './layouts/manufacturer_form_layout';
import AdminManufacturerDetailLayout from './layouts/admin_manufacturer_detail_layout';
import { iocContainer } from './models/ioc_container';
import ProductFormLayout from './layouts/product_form_layout';
import { ProducerType, type CatalogSearchProduct, type Product } from './models/data_types';

import { CategoryType, Item, ItemType } from './utils/types';
import AdminOrdersLayout from './layouts/admin_orders_layout';
import AdminOrderDetailLayout from './layouts/admin_order_detail_layout';
import AdminProductOverviewLayout from './layouts/admin_product_overview_layout';
import PharmacistManagementLayout from './layouts/pharmacist_management_layout';
import PharmacistDetailLayout from './layouts/pharmacist_detail_layout';
import FavoritesLayout from './layouts/favorites_layout';
import { t, type LanguageCode } from './i18n';
import AdminOffersManagementLayout from './layouts/admin_offers_management_layout';
import ProviderManagementLayout from './layouts/provider_management_layout';
import ProviderFormLayout from './layouts/provider_form_layout';
import ProviderDetailsLayout from './layouts/provider_details_layout';
import AdminOfferFormLayout from './layouts/admin_offer_form_layout';
import AdminOfferExcelImportLayout from './layouts/admin_offer_excel_import_layout';
import AdminProductDetailLayout from './layouts/admin_product_detail_layout';
import AdminOfferDetailLayout from './layouts/admin_offer_detail_layout';
import { invalidateLayoutCachePrefix } from './state/layout_cache';

function useDoubleBackToExit(resetKey: string, language: LanguageCode) {
  const pendingExit = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = () => {
    pendingExit.current = false;
    if (exitTimer.current) clearTimeout(exitTimer.current);
    exitTimer.current = null;
  };

  useEffect(() => {
    reset();
  }, [resetKey]);

  useEffect(() => () => {
    if (exitTimer.current) clearTimeout(exitTimer.current);
  }, []);

  const handle = () => {
    if (Platform.OS !== 'android') return false;
    if (pendingExit.current) {
      BackHandler.exitApp();
      return true;
    }

    pendingExit.current = true;
    ToastAndroid.show(t('pressBackAgain', language), ToastAndroid.SHORT);
    exitTimer.current = setTimeout(reset, 2000);
    return true;
  };

  return handle;
}

function AppContent() {
  const [tab, setTab] = useState<Tab>('home');
  const [selectedCategory, setSelectedCategory] = useState<CategoryType | null>(null);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [selectedSpecialtyId, setSelectedSpecialtyId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [navVisible, setNavVisible] = useState(true);
  const [showFavorites, setShowFavorites] = useState(false);
  const [cartOrigin, setCartOrigin] = useState<Tab>('home');
  const [tabBarHeight, setTabBarHeight] = useState(62);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const insets = useSafeAreaInsets();
  const lastScrollY = useRef(0);
  const { language, setLanguage, cartCount, unreadNotifications } = useAppState();
  const [searchMode, setSearchMode] = useState<SearchMode>('offers');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductCatalogId, setSelectedProductCatalogId] = useState<string | null>(null);
  const [selectedOfferProviderId, setSelectedOfferProviderId] = useState<string | null>(null);
  const [selectedOfferProductId, setSelectedOfferProductId] = useState<string | null>(null);
  const [excelImportOrigin, setExcelImportOrigin] = useState<'dashboard' | 'admin-offers' | 'provider-details'>('admin-offers');
  const [excelImportProviderId, setExcelImportProviderId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const clearSectionState = () => {
    setSelectedItem(null);
    setSelectedSpecialtyId(null);
    setSelectedProductId(null);
    setShowCart(false);
    setShowNotifications(false);
    setShowCheckout(false);
  };

  const renderContent = () => {
    if (showNotifications) return <NotificationsLayout
      language={language}
      role="pharmacist"
      onBack={() => setShowNotifications(false)}
      onNavigate={(destination) => {
        setShowNotifications(false);
        if (destination.entityType === 'order') setTab('orders');
      }}
    />;

    if (showCheckout) {
      return <CheckoutLayout language={language} onBack={() => setShowCheckout(false)} onComplete={() => { setShowCheckout(false); setTab('home'); }} />;
    }

    if (showCart) {
      return <CartLayout onBack={() => setShowCart(false)} onAddItems={() => { setShowCart(false); setTab('search'); }} onCheckout={() => { setShowCart(false); setShowCheckout(true); }} />;
    }

    if (selectedProductId) {
      return <ProductDetailLayout productId={selectedProductId} language={language} onBack={() => setSelectedProductId(null)} />;
    }

    if (selectedSpecialtyId) {
      return <SpecialtyDetailLayout specialtyId={selectedSpecialtyId} language={language} onBack={() => setSelectedSpecialtyId(null)} onProductSelected={setSelectedProductId} />;
    }

    if (selectedItem) {
      if ((selectedItem as any).type === 'store') {
        return <StoreDetailLayout storeId={selectedItem.id} language={language} onBack={() => setSelectedItem(null)} onProductSelected={(productId) => { setSelectedProductId(productId); setSelectedItem(null); }} />;
      }

      if ((selectedItem as any).type === 'factory') {
        return <FactoryDetailLayout factoryId={selectedItem.id} language={language} onBack={() => setSelectedItem(null)} onProductSelected={(productId) => { setSelectedProductId(productId); setSelectedItem(null); }} />;
      }

      if ((selectedItem as any).type === ItemType.Store) {
        return <StoreDetailLayout storeId={selectedItem.id} language={language} onBack={() => setSelectedItem(null)} onProductSelected={(productId) => setSelectedProductId(productId)} />;
      }

      if ((selectedItem as any).type === ItemType.Factory) {
        return <FactoryDetailLayout factoryId={selectedItem.id} language={language} onBack={() => setSelectedItem(null)} onProductSelected={(productId) => setSelectedProductId(productId)} />;
      }

      return <ItemDetailLayout item={selectedItem} language={language} onBack={() => setSelectedItem(null)} />;
    }

    if (selectedCategory) {
      const closeCategory = () => { setSelectedCategory(null); setTab('home'); clearSectionState(); };

      if (selectedCategory === CategoryType.BestPrices) {
        return <BestPricesLayout language={language} onBack={closeCategory} onProductSelected={setSelectedProductId} />;
      }

      if (selectedCategory === CategoryType.Specialty) {
        return <SpecialtyLayout language={language} onBack={closeCategory} onSpecialtySelected={setSelectedSpecialtyId} />;
      }

      if (selectedCategory === CategoryType.Manufacturers) {
        return <ManufacturersLayout language={language} onBack={closeCategory} onManufacturerSelected={(manufacturerId) => setSelectedItem({ id: manufacturerId, type: 'factory' } as any)} />;
      }

      if (selectedCategory === CategoryType.Stores) {
        return <StoresLayout language={language} onBack={closeCategory} onStoreSelected={(storeId) => setSelectedItem({ id: storeId, type: 'store' } as any)} />;
      }

      if (selectedCategory === CategoryType.Cosmetics) {
        return <BeautyProductsLayout language={language} onBack={closeCategory} onProductSelected={setSelectedProductId} />;
      }
    }

    if (tab === 'home') {
      return <Home language={language} notificationsCount={unreadNotifications} onLanguageChange={setLanguage} onCategorySelected={setSelectedCategory} onNotificationsPress={() => setShowNotifications(true)} onSearchPress={() => setTab('search')} />;
    }

    if (tab === 'search') {
      return <Search language={language} initialMode={searchMode} initialQuery={searchQuery} onModeChange={setSearchMode} onQueryChange={setSearchQuery} onProductSelected={(productId) => setSelectedProductId(productId)} />;
    }

    if (tab === 'orders') return <OrdersLayout language={language} onBack={() => setTab('home')} />;

    if (showFavorites) {
      return <FavoritesLayout
        language={language}
        onBack={() => setShowFavorites(false)}
        onProductSelected={setSelectedProductId}
      />;
    }

    const showProfile = tab === 'profile' && !showCart && !showCheckout && !showNotifications && !selectedProductId && !selectedItem && !selectedSpecialtyId && !selectedCategory;

    return showProfile ? <ProfileLayout language={language} onBack={() => setTab('home')} onFavorites={() => setShowFavorites(true)} /> : null;
  };

  const showTabBar = !showCart && !showNotifications && !showCheckout && !selectedProductId && !selectedItem && !selectedSpecialtyId && !selectedCategory;
  const showGlobalCart = tab !== 'profile' && !showFavorites && !showCart && !showCheckout && !showNotifications;
  const handleDoubleBack = useDoubleBackToExit(`${tab}:${showCart}:${showCheckout}:${showNotifications}:${showFavorites}:${selectedCategory}:${selectedItem?.id}:${selectedSpecialtyId}:${selectedProductId}`, language);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (keyboardVisible) {
        Keyboard.dismiss();
        return true;
      }
      if (showCheckout) {
        setShowCheckout(false);
        setShowCart(true);
        return true;
      }
      if (showCart) {
        setShowCart(false);
        setTab(cartOrigin);
        return true;
      }
      if (showNotifications) { setShowNotifications(false); return true; }
      if (showFavorites) { setShowFavorites(false); return true; }
      if (selectedProductId) { setSelectedProductId(null); return true; }
      if (selectedSpecialtyId) { setSelectedSpecialtyId(null); return true; }
      if (selectedItem) { setSelectedItem(null); return true; }
      if (selectedCategory) { setSelectedCategory(null); setTab('home'); return true; }
      if (tab !== 'home') { setTab('home'); return true; }

      return handleDoubleBack();
    });

    return () => subscription.remove();
  }, [keyboardVisible, tab, cartOrigin, showCart, showCheckout, showNotifications, showFavorites, selectedCategory, selectedItem, selectedSpecialtyId, selectedProductId, handleDoubleBack]);

  return (
    <SafeAreaView edges={['top']} style={styles.container}>
      <View style={styles.content}>{renderContent()}</View>
      {showTabBar && <NavBar active={tab} language={language} onChange={(nextTab) => { setShowFavorites(false); setTab(nextTab); }} onLayoutHeight={setTabBarHeight} />}
      {showGlobalCart && (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => { setCartOrigin(tab); setShowCart(true); }}
          accessibilityLabel={t('cartItems', language, { count: cartCount })}
          style={{ position: 'absolute', right: 18, bottom: showTabBar ? tabBarHeight + 12 : insets.bottom + 18, width: 52, height: 52, borderRadius: 26, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', zIndex: 20, elevation: 8, shadowColor: '#102A43', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }}
        >
          <Ionicons name="cart-outline" size={24} color="#FFFFFF" />
          {cartCount > 0 && <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#FF5A5F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900' }}>{cartCount}</Text></View>}
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

export default function HomeScreen() {
  return (
    <AuthStateProvider>
      <AppStateProvider>
        <RoleBasedApp />
      </AppStateProvider>
    </AuthStateProvider>
  );
}

function RoleBasedApp() {
  const { language } = useAppState();
  const { user, isRestoring, sessionPresent, profileStatus, profileError, retryProfile } = useAuthState();

  if (__DEV__) {
    console.log('[DIAG][navigation] auth route state', {
      at: new Date().toISOString(),
      isRestoring,
      userId: user?.id ?? null,
      role: user?.role ?? null,
    });
  }

  if (isRestoring) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FF' }}>
          <View />
        </View>
      </SafeAreaView>
    );
  }

  if (sessionPresent && profileStatus === 'temporary-error') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FF', padding: 24 }}>
          <Text>{profileError}</Text>
          <TouchableOpacity onPress={() => void retryProfile()} style={{ marginTop: 16, height: 48, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{t('retry', language)}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (sessionPresent && profileStatus === 'missing') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FF', padding: 24 }}>
          <Text>{profileError}</Text>
          <TouchableOpacity onPress={() => void retryProfile()} style={{ marginTop: 16, height: 48, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{t('retry', language)}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (sessionPresent && profileStatus === 'pending') {
    return <AuthLayout />;
  }

  if (sessionPresent && (profileStatus === 'rejected' || profileStatus === 'inactive')) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FF', padding: 24 }}>
          <Text>{profileError ?? t(profileStatus, language)}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!user) return <AuthLayout />;
  if (user.role === 'admin') return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.container}>
      <AdminApp />
    </SafeAreaView>
  );

  return <AppContent />;
}

function AdminApp() {
  const { language, setActiveLayout, unreadNotifications } = useAppState();
  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';

  const [screen, setScreen] = useState<'dashboard' | 'store-list' | 'store-form' | 'store-detail' | 'manufacturer-list' | 'manufacturer-form' | 'manufacturer-detail' | 'provider-management' | 'provider-form' | 'provider-details' | 'offer-form' | 'offer-excel-import' | 'offer-detail' | 'provider-product-form' | 'admin-orders' | 'admin-order-detail' | 'admin-offers' | 'product-overview' | 'admin-product-detail' | 'pharmacist-list' | 'pharmacist-detail' | 'admin-profile' | 'notifications'>('dashboard');
  const [adminOffersRefreshVersion, setAdminOffersRefreshVersion] = useState(0);
  const [selectedProductCatalogId, setSelectedProductCatalogId] = useState<string | null>(null);
  const [selectedOfferProviderId, setSelectedOfferProviderId] = useState<string | null>(null);
  const [selectedOfferProductId, setSelectedOfferProductId] = useState<string | null>(null);
  const [excelImportOrigin, setExcelImportOrigin] = useState<'dashboard' | 'admin-offers' | 'provider-details'>('admin-offers');
  const [excelImportProviderId, setExcelImportProviderId] = useState<string | undefined>(undefined);
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [editingStoreId, setEditingStoreId] = useState<string | undefined>(undefined);
  const [selectedFactoryId, setSelectedFactoryId] = useState<string | null>(null);
  const [editingFactoryId, setEditingFactoryId] = useState<string | undefined>(undefined);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [editingProviderId, setEditingProviderId] = useState<string | undefined>(undefined);
  const [storeFeedback, setStoreFeedback] = useState('');
  const [manufacturerFeedback, setManufacturerFeedback] = useState('');
  const [providerType, setProviderType] = useState<'store' | 'manufacturer'>('store');
  const [providerId, setProviderId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [productOverviewStockFilter, setProductOverviewStockFilter] = useState<'all' | 'available' | 'low_stock' | 'out_of_stock'>('all');
  const now = new Date();
  const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const currentMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const currentMonthEndDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(currentMonthEnd).padStart(2, '0')}`;
  const [adminOrdersStatusFilters, setAdminOrdersStatusFilters] = useState<Array<'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled'>>([]);
  const [adminOrdersStartDate, setAdminOrdersStartDate] = useState(currentMonthStart);
  const [adminOrdersEndDate, setAdminOrdersEndDate] = useState(currentMonthEndDate);
  const [providerDetailsOrigin, setProviderDetailsOrigin] = useState<'provider-management' | 'offers'>('provider-management');
  const [offerFormOrigin, setOfferFormOrigin] = useState<'admin-offers' | 'provider-details'>('admin-offers');
  const [offerFormProviderId, setOfferFormProviderId] = useState<string | undefined>(undefined);
  const [manufacturerListRefresh, setManufacturerListRefresh] = useState(0);
  const [selectedPharmacistId, setSelectedPharmacistId] = useState<string | null>(null);
  const [pharmacistInitialStatus, setPharmacistInitialStatus] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'inactive'>('all');
  const [adminOrdersSearch, setAdminOrdersSearch] = useState('');
  const [searchSourceProduct, setSearchSourceProduct] = useState<CatalogSearchProduct | null>(null);
  const [providerProduct, setProviderProduct] = useState<Product | undefined>(undefined);

  const openStoreForm = (storeId?: string) => { setEditingStoreId(storeId); setScreen('store-form'); };
  const openManufacturerForm = (factoryId?: string) => { setEditingFactoryId(factoryId); setScreen('manufacturer-form'); };

  useEffect(() => {
    setActiveLayout(`admin:${screen}`);
  }, [screen, setActiveLayout]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'dashboard') return true;
      if (screen === 'notifications') { setScreen('dashboard'); return true; }
      if (screen === 'provider-management') { setScreen('dashboard'); return true; }
      if (screen === 'provider-details') { setScreen(providerDetailsOrigin === 'offers' ? 'admin-offers' : 'provider-management'); return true; }
      if (screen === 'provider-form') { setScreen(editingProviderId ? 'provider-details' : 'provider-management'); return true; }
      if (screen === 'provider-product-form') { setScreen(selectedProviderId ? 'provider-details' : 'provider-management'); return true; }
      if (screen === 'admin-orders') { setScreen('dashboard'); return true; }
      if (screen === 'admin-order-detail') { setScreen('admin-orders'); return true; }
      if (screen === 'admin-offers') { setScreen('dashboard'); return true; }
      if (screen === 'product-overview') { setScreen('dashboard'); return true; }
      if (screen === 'pharmacist-list') { setScreen('dashboard'); return true; }
      if (screen === 'pharmacist-detail') { setScreen('pharmacist-list'); return true; }
      if (screen === 'admin-profile') { setScreen('dashboard'); return true; }
      if (screen === 'offer-form') { setScreen(offerFormOrigin); return true; }
      if (screen === 'offer-excel-import') { setScreen(excelImportOrigin); return true; }
      if (screen === 'admin-product-detail') { setScreen('product-overview'); return true; }
      if (screen === 'offer-detail') { setScreen('admin-offers'); return true; }
      return true;
    });

    return () => subscription.remove();
  }, [screen, editingProviderId, selectedProviderId, providerType]);

  if (screen === 'manufacturer-list') {
    return <ManufacturerManagementLayout refreshToken={manufacturerListRefresh} onBack={() => setScreen('dashboard')} onAdd={() => openManufacturerForm()} onSelected={(factoryId) => { setSelectedFactoryId(factoryId); setScreen('manufacturer-detail'); }} feedback={manufacturerFeedback} />;
  }
  if (screen === 'manufacturer-detail' && selectedFactoryId) {
    return <AdminManufacturerDetailLayout
      factoryId={selectedFactoryId}
      onBack={() => setScreen('manufacturer-list')}
      onEdit={(factoryId) => openManufacturerForm(factoryId)}
      onAddProduct={() => { setProviderType('manufacturer'); setProviderId(selectedFactoryId); setScreen('provider-product-form'); }}
      onEditProduct={(product) => { setProviderType('manufacturer'); setProviderId(selectedFactoryId); setProviderProduct(product); setScreen('provider-product-form'); }}
    />;
  }
  if (screen === 'manufacturer-form') {
    return <ManufacturerFormLayout
      factoryId={editingFactoryId}
      onBack={() => setScreen(editingFactoryId ? 'manufacturer-detail' : 'manufacturer-list')}
      onSaved={(message) => { setManufacturerFeedback(message); setManufacturerListRefresh((value) => value + 1); setEditingFactoryId(undefined); setScreen('manufacturer-list'); }}
    />;
  }

  if (screen === 'provider-management') {
    return <ProviderManagementLayout
      onBack={() => setScreen('dashboard')}
      onAdd={() => { setEditingProviderId(undefined); setScreen('provider-form'); }}
      onEdit={(providerId) => { setEditingProviderId(providerId); setSelectedProviderId(providerId); setScreen('provider-form'); }}
      onSelected={(providerId) => { setProviderDetailsOrigin('provider-management'); setSelectedProviderId(providerId); setScreen('provider-details'); }}
    />;
  }
  if (screen === 'provider-form') {
    return <ProviderFormLayout
      providerId={editingProviderId}
      onBack={() => setScreen(editingProviderId ? 'provider-details' : 'provider-management')}
      onSaved={() => {
        invalidateLayoutCachePrefix('admin:providers:', accountScope);
        invalidateLayoutCachePrefix('admin:provider-detail:', accountScope);
        setScreen(editingProviderId ? 'provider-details' : 'provider-management');
      }}
    />;
  }
  if (screen === 'provider-details' && selectedProviderId) {
    return <ProviderDetailsLayout
      providerId={selectedProviderId}
      onBack={() => setScreen(providerDetailsOrigin === 'offers' ? 'admin-offers' : 'provider-management')}
      onEdit={(providerId) => { setEditingProviderId(providerId); setScreen('provider-form'); }}
      onAddOffer={(providerId) => { setOfferFormOrigin('provider-details'); setOfferFormProviderId(providerId); setScreen('offer-form'); }}
      onImportOffers={(providerId) => { setExcelImportOrigin('provider-details'); setExcelImportProviderId(providerId); setScreen('offer-excel-import'); }}
      onOfferSelected={(providerId, productId) => { setSelectedOfferProviderId(providerId); setSelectedOfferProductId(productId); setScreen('offer-detail'); }}
    />;
  }
  if (screen === 'offer-form') {
    return <AdminOfferFormLayout
      preselectedProviderId={offerFormProviderId}
      onBack={() => setScreen(offerFormOrigin)}
      onSaved={() => {
        invalidateLayoutCachePrefix('admin:offers:', accountScope);
        invalidateLayoutCachePrefix('admin:offer-detail:', accountScope);
        invalidateLayoutCachePrefix('admin:provider-detail:', accountScope);
        invalidateLayoutCachePrefix('admin:products:', accountScope);
        setScreen(offerFormOrigin);
      }}
    />;
  }
  if (screen === 'offer-excel-import') {
    return <AdminOfferExcelImportLayout
      initialProviderId={excelImportProviderId}
      onBack={() => setScreen(excelImportOrigin)}
      onSuccess={() => {
        invalidateLayoutCachePrefix('admin:offers:', accountScope);
        invalidateLayoutCachePrefix('admin:offer-detail:', accountScope);
        invalidateLayoutCachePrefix('admin:provider-detail:', accountScope);
        invalidateLayoutCachePrefix('admin:products:', accountScope);
        setAdminOffersRefreshVersion((value) => value + 1);
        setScreen(excelImportOrigin);
      }}
    />;
  }

  if (screen === 'admin-orders') {
    return <AdminOrdersLayout
      initialStatuses={adminOrdersStatusFilters}
      initialStartDate={adminOrdersStartDate}
      initialEndDate={adminOrdersEndDate}
      initialSearch={adminOrdersSearch}
      onFiltersChange={(statuses, startDate, endDate, search) => { setAdminOrdersStatusFilters(statuses); setAdminOrdersStartDate(startDate); setAdminOrdersEndDate(endDate); setAdminOrdersSearch(search); }}
      onBack={() => setScreen('dashboard')}
      onOrderSelected={(orderId) => { setSelectedOrderId(orderId); setScreen('admin-order-detail'); }}
    />;
  }
  if (screen === 'admin-order-detail' && selectedOrderId) {
    return <AdminOrderDetailLayout orderId={selectedOrderId} onBack={() => setScreen('admin-orders')} />;
  }

  if (screen === 'admin-offers') {
    return <AdminOffersManagementLayout
      onBack={() => setScreen('dashboard')}
      onProviderSelected={(providerId) => { setProviderDetailsOrigin('offers'); setSelectedProviderId(providerId); setScreen('provider-details'); }}
      onAddOffer={() => { setOfferFormOrigin('admin-offers'); setOfferFormProviderId(undefined); setScreen('offer-form'); }}
      onImportOffers={() => { setExcelImportOrigin('admin-offers'); setExcelImportProviderId(undefined); setScreen('offer-excel-import'); }}
      onOfferSelected={(providerId, productId) => { setSelectedOfferProviderId(providerId); setSelectedOfferProductId(productId); setScreen('offer-detail'); }}
      refreshVersion={adminOffersRefreshVersion}
    />;
  }

  if (screen === 'offer-detail' && selectedOfferProviderId && selectedOfferProductId) {
    return <AdminOfferDetailLayout
      providerId={selectedOfferProviderId}
      productId={selectedOfferProductId}
      onBack={() => setScreen('admin-offers')}
      onProviderDetails={(providerId) => { setProviderDetailsOrigin('offers'); setSelectedProviderId(providerId); setScreen('provider-details'); }}
    />;
  }

  if (screen === 'admin-product-detail' && selectedProductCatalogId) {
    return <AdminProductDetailLayout productId={selectedProductCatalogId} onBack={() => setScreen('product-overview')} />;
  }

  if (screen === 'product-overview') {
    return <AdminProductOverviewLayout
      onBack={() => setScreen('dashboard')}
      initialStockFilter={productOverviewStockFilter}
      onProductSelected={(product) => {
        setSelectedProductCatalogId(product.id);
        setScreen('admin-product-detail');
      }}
    />;
  }

  if (screen === 'pharmacist-list') {
    return <PharmacistManagementLayout
      initialStatus={pharmacistInitialStatus}
      onStatusChange={(status) => setPharmacistInitialStatus(status)}
      onBack={() => setScreen('dashboard')}
      onSelected={(pharmacistId) => { setSelectedPharmacistId(pharmacistId); setScreen('pharmacist-detail'); }}
    />;
  }
  if (screen === 'pharmacist-detail' && selectedPharmacistId) {
    return <PharmacistDetailLayout pharmacistId={selectedPharmacistId} onBack={() => setScreen('pharmacist-list')} />;
  }

  if (screen === 'notifications') {
    return <NotificationsLayout
      language={language}
      role="admin"
      onBack={() => setScreen('dashboard')}
      onNavigate={(destination) => {
        if (destination.entityType === 'pharmacist') {
          setSelectedPharmacistId(destination.entityId);
          setScreen('pharmacist-detail');
        } else if (destination.entityType === 'order') {
          setSelectedOrderId(destination.entityId);
          setScreen('admin-order-detail');
        } else if (destination.entityType === 'offer') {
          setSelectedProviderId(destination.entityId);
          setProviderDetailsOrigin('offers');
          setScreen('provider-details');
        }
      }}
    />;
  }

  if (screen === 'admin-profile') {
    return <ProfileLayout language={language} mode="admin" onBack={() => setScreen('dashboard')} />;
  }

  return <AdminLayout
    onManageOrders={(status) => {
      setAdminOrdersStatusFilters(status === 'pending' ? ['pending'] : []);
      setAdminOrdersStartDate(currentMonthStart);
      setAdminOrdersEndDate(currentMonthEndDate);
      setAdminOrdersSearch('');
      setScreen('admin-orders');
    }}
    onPharmacists={(status) => { setPharmacistInitialStatus(status ?? 'all'); setScreen('pharmacist-list'); }}
    onProfile={() => setScreen('admin-profile')}
    onProviderManagement={() => setScreen('provider-management')}
    onProductListings={() => { setProductOverviewStockFilter('all'); setScreen('product-overview'); }}
    onOffers={() => setScreen('admin-offers')}
    onImportFromExcel={() => { setExcelImportOrigin('dashboard'); setExcelImportProviderId(undefined); setScreen('offer-excel-import'); }}
    onOrderSelected={(orderId) => { setSelectedOrderId(orderId); setScreen('admin-order-detail'); }}
    onNotifications={() => setScreen('notifications')}
    unreadNotifications={unreadNotifications}
    />;
}

