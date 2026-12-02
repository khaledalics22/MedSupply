import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useEffect, useState } from "react";

import { iocContainer } from "../../models/ioc_container";
import { getStockStatus } from "../../models/database";
import { authService } from "../../models/auth_service";
import { useAuthState } from "../../state/auth_state";
import { t } from "../../i18n";
import { useAppState } from "../../state/app_state";
import styles from "./styles";

type SummaryCardProps = {
  label: string;
  count: number;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  backgroundColor: string;
};
function SummaryCard({
  label,
  count,
  icon,
  color,
  backgroundColor,
}: SummaryCardProps) {
  return (
    <View style={styles.summaryCard}>
      <View style={[styles.summaryIcon, { backgroundColor }]}>
        <Ionicons name={icon} size={21} color={color} />
      </View>
      <Text style={styles.summaryCount}>{count}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

export default function AdminLayout({
  onStoreManagement,
  onAddStore,
  onManufacturerManagement,
  onAddManufacturer,
  onManageOrders,
  onProductOverview,
  onLowStockOverview,
  onPharmacists,
  onProfile,
}: {
  onStoreManagement: () => void;
  onAddStore: () => void;
  onManufacturerManagement: () => void;
  onAddManufacturer: () => void;
  onManageOrders: (
    status?: "pending" | "approved" | "rejected" | "completed",
  ) => void;
  onProductOverview: () => void;
  onLowStockOverview: () => void;
  onPharmacists: (
    status?: "all" | "pending" | "active" | "rejected" | "inactive",
  ) => void;
  onProfile: () => void;
}) {
  const { user, logout } = useAuthState();
  const { language } = useAppState();
  const database = iocContainer.getDatabase();
  const [pharmacists, setPharmacists] = useState<
    import("../../models/auth").User[]
  >([]);
  const [stores, setStores] = useState<
    import("../../models/data_types").Store[]
  >([]);
  const [manufacturers, setManufacturers] = useState<
    import("../../models/data_types").Factory[]
  >([]);
  const [products, setProducts] = useState<
    import("../../models/data_types").Product[]
  >([]);
  const [orders, setOrders] = useState<
    import("../../models/data_types").Order[]
  >([]);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState(false);
  const [dashboardRefresh, setDashboardRefresh] = useState(0);
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  const currency = t("currencyEGP", language);

  const activeStores = stores.filter(
    (store) => store.status === "active",
  ).length;
  const activeManufacturers = manufacturers.filter(
    (manufacturer) => manufacturer.status === "active",
  ).length;
  const activeProducts = products.filter(
    (product) => product.isAvailable && product.stockQuantity > 0,
  ).length;
  const lowStockProducts = products.filter(
    (product) =>
      getStockStatus(product.stockQuantity, product.isAvailable) ===
      "low_stock",
  ).length;
  const outOfStockProducts = products.filter(
    (product) =>
      getStockStatus(product.stockQuantity, product.isAvailable) ===
      "out_of_stock",
  ).length;
  const pendingOrderCount = orders.filter(
    (order) => order.status === "pending",
  ).length;
  const approvedOrderCount = orders.filter(
    (order) => order.status === "approved",
  ).length;
  const rejectedOrderCount = orders.filter(
    (order) => order.status === "rejected",
  ).length;
  const completedOrderCount = orders.filter(
    (order) => order.status === "completed",
  ).length;
  const pendingOrders = orders.filter((order) => order.status === "pending");
  const pendingPreview = [...pendingOrders]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, 3);

  const formatDate = (date: string) => {
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime())
      ? date
      : parsed.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
  };

  const actions: {
    label:
      | "storeManagement"
      | "manufacturerManagement"
      | "addProduct"
      | "manageOrders";
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [
    { label: "storeManagement", icon: "storefront-outline" },
    { label: "manufacturerManagement", icon: "business-outline" },
    { label: "addProduct", icon: "cube-outline" },
    { label: "manageOrders", icon: "receipt-outline" },
  ];

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      setDashboardLoading(true);
      setDashboardError(false);
      try {
        const [storeItems, manufacturerItems, pharmacistItems, orderItems] =
          await Promise.all([
            database.getStoresAsync(true),
            database.getFactoriesAsync(true),
            authService.getPharmacists(),
            database.getAllOrdersAsync(),
          ]);
        const [storeProducts, manufacturerProducts] = await Promise.all([
          Promise.all(
            storeItems.map((store) =>
              database.getProductsByStoreAsync(store.id),
            ),
          ),
          Promise.all(
            manufacturerItems.map((manufacturer) =>
              database.getProductsByManufacturerAsync(manufacturer.id),
            ),
          ),
        ]);
        if (!active) return;
        const combinedProducts = [
          ...storeProducts.flat(),
          ...manufacturerProducts.flat(),
        ];
        setStores(storeItems);
        setManufacturers(manufacturerItems);
        setPharmacists(pharmacistItems);
        setOrders(orderItems);
        setProducts(
          Array.from(
            new Map(
              combinedProducts.map((product) => [product.id, product]),
            ).values(),
          ),
        );
      } catch {
        if (active) setDashboardError(true);
      } finally {
        if (active) setDashboardLoading(false);
      }
    };
    void loadDashboard();
    return () => {
      active = false;
    };
  }, [database, dashboardRefresh]);

  const pharmacistCounts = {
    total: pharmacists.length,
    pending: pharmacists.filter(
      (pharmacist) => pharmacist.accountStatus === "pending",
    ).length,
    active: pharmacists.filter(
      (pharmacist) => pharmacist.accountStatus === "active",
    ).length,
    inactive: pharmacists.filter(
      (pharmacist) => pharmacist.accountStatus === "inactive",
    ).length,
  };

  if (dashboardLoading)
    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <View
          style={[
            styles.header,
            { flexDirection: isArabic ? "row-reverse" : "row" },
          ]}
        >
          <View style={styles.brandMark}>
            <Ionicons name="shield-checkmark" size={24} color="#FFFFFF" />
          </View>
          <View style={styles.headerText}>
            <Text
              style={[
                styles.title,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("adminDashboard", language)}
            </Text>
            <Text
              style={[
                styles.subtitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {user?.fullName}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.profileButton}
              onPress={onProfile}
              accessibilityLabel={t("profile", language)}
              accessibilityRole="button"
            >
              <Ionicons
                name="person-circle-outline"
                size={22}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.emptyState}>
          <Ionicons name="reload" size={32} color="#208AEF" />
          <Text
            style={[
              styles.emptyTitle,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("loadingDashboard", language)}
          </Text>
        </View>
      </View>
    );

  if (dashboardError)
    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <View
          style={[
            styles.header,
            { flexDirection: isArabic ? "row-reverse" : "row" },
          ]}
        >
          <View style={styles.brandMark}>
            <Ionicons name="shield-checkmark" size={24} color="#FFFFFF" />
          </View>
          <View style={styles.headerText}>
            <Text
              style={[
                styles.title,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("adminDashboard", language)}
            </Text>
            <Text
              style={[
                styles.subtitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {user?.fullName}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.profileButton}
              onPress={onProfile}
              accessibilityLabel={t("profile", language)}
              accessibilityRole="button"
            >
              <Ionicons
                name="person-circle-outline"
                size={22}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.emptyState}>
          <Ionicons name="warning-outline" size={32} color="#BE123C" />
          <Text
            style={[
              styles.emptyTitle,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("unableLoadDashboard", language)}
          </Text>
          <Text
            style={[
              styles.emptyText,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("unableLoadDashboardStatistics", language)}
          </Text>
          <TouchableOpacity
            style={styles.viewAllButton}
            onPress={() => setDashboardRefresh((value) => value + 1)}
          >
            <Text style={styles.viewAllText}>{t("retry", language)}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View
        style={[
          styles.header,
          { flexDirection: isArabic ? "row-reverse" : "row" },
        ]}
      >
        <View style={styles.brandMark}>
          <Ionicons name="shield-checkmark" size={14} color="#FFFFFF" />
        </View>
        <View style={styles.headerText}>
          <Text
            style={[
              styles.title,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("adminDashboard", language)}
          </Text>
          <Text
            style={[
              styles.subtitle,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {user?.fullName}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.profileButton}
            onPress={onProfile}
            accessibilityLabel={t("profile", language)}
            accessibilityRole="button"
          >
            <Ionicons name="person-circle-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.summaryGrid}>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onPharmacists("all")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("totalPharmacists", language)}
              count={pharmacistCounts.total}
              icon="people-outline"
              color="#208AEF"
              backgroundColor="#EAF4FF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onPharmacists("pending")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("pendingPharmacists", language)}
              count={pharmacistCounts.pending}
              icon="time-outline"
              color="#D97706"
              backgroundColor="#FEF3C7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onPharmacists("active")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("activePharmacists", language)}
              count={pharmacistCounts.active}
              icon="person-add-outline"
              color="#16794A"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onPharmacists("inactive")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("inactivePharmacists", language)}
              count={pharmacistCounts.inactive}
              icon="person-remove-outline"
              color="#64748B"
              backgroundColor="#F1F5F9"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onStoreManagement}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("totalStores", language)}
              count={stores.length}
              icon="storefront-outline"
              color="#208AEF"
              backgroundColor="#EAF4FF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onStoreManagement}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("activeStores", language)}
              count={activeStores}
              icon="checkmark-circle-outline"
              color="#16794A"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onManufacturerManagement}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("totalManufacturers", language)}
              count={manufacturers.length}
              icon="business-outline"
              color="#7C3AED"
              backgroundColor="#F3E8FF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onManufacturerManagement}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("activeManufacturers", language)}
              count={activeManufacturers}
              icon="checkmark-circle-outline"
              color="#16794A"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onProductOverview}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("productListings", language)}
              count={products.length}
              icon="cube-outline"
              color="#0F9F6E"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onProductOverview}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("activeProducts", language)}
              count={activeProducts}
              icon="checkmark-done-outline"
              color="#16794A"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onLowStockOverview}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("lowStockProducts", language)}
              count={lowStockProducts}
              icon="warning-outline"
              color="#D97706"
              backgroundColor="#FEF3C7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onProductOverview}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("outOfStockProducts", language)}
              count={outOfStockProducts}
              icon="close-circle-outline"
              color="#BE123C"
              backgroundColor="#FFE4E6"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onManageOrders("pending")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("pendingOrders", language)}
              count={pendingOrderCount}
              icon="time-outline"
              color="#D97706"
              backgroundColor="#FEF3C7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onManageOrders("approved")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("approvedOrders", language)}
              count={approvedOrderCount}
              icon="checkmark-circle-outline"
              color="#16794A"
              backgroundColor="#DCFCE7"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onManageOrders("rejected")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("rejectedOrders", language)}
              count={rejectedOrderCount}
              icon="close-circle-outline"
              color="#BE123C"
              backgroundColor="#FFE4E6"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={() => onManageOrders("completed")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("completedOrders", language)}
              count={completedOrderCount}
              icon="checkmark-done-outline"
              color="#4338CA"
              backgroundColor="#E0E7FF"
            />
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <Text
            style={[
              styles.sectionTitle,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("quickActions", language)}
          </Text>
          <View style={styles.actionGrid}>
            {actions.map((action) => (
              <TouchableOpacity
                key={action.label}
                style={styles.actionCard}
                disabled={
                  action.label !== "storeManagement" &&
                  action.label !== "manufacturerManagement" &&
                  action.label !== "manageOrders"
                }
                activeOpacity={0.8}
                onPress={
                  action.label === "storeManagement"
                    ? onStoreManagement
                    : action.label === "manufacturerManagement"
                      ? onManufacturerManagement
                      : action.label === "manageOrders"
                        ? () => onManageOrders()
                        : undefined
                }
              >
                <View style={styles.actionIcon}>
                  <Ionicons name={action.icon} size={22} color="#208AEF" />
                </View>
                <Text
                  style={[
                    styles.actionText,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {t(action.label, language)}
                </Text>
                <Text
                  style={[
                    styles.actionStatus,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {action.label === "storeManagement" ||
                  action.label === "manufacturerManagement" ||
                  action.label === "manageOrders"
                    ? t("openManagement", language)
                    : t("comingSoon", language)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <View
            style={[
              styles.sectionHeader,
              { flexDirection: isArabic ? "row-reverse" : "row" },
            ]}
          >
            <Text
              style={[
                styles.sectionTitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("pendingOrders", language)}
            </Text>
            {pendingOrders.length > 0 ? (
              <Text
                style={[
                  styles.previewCount,
                  { writingDirection: textDirection },
                ]}
              >
                {t("awaitingReview", language, { count: pendingOrders.length })}
              </Text>
            ) : null}
          </View>
          {pendingPreview.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="checkmark-done-outline"
                  size={26}
                  color="#208AEF"
                />
              </View>
              <Text
                style={[
                  styles.emptyTitle,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("noPendingOrders", language)}
              </Text>
              <Text
                style={[
                  styles.emptyText,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("pendingOrdersHint", language)}
              </Text>
            </View>
          ) : (
            <View>
              {pendingPreview.map((order) => (
                <View key={order.id} style={styles.orderCard}>
                  <View
                    style={[
                      styles.orderHeader,
                      { flexDirection: isArabic ? "row-reverse" : "row" },
                    ]}
                  >
                    <Text style={styles.orderId} numberOfLines={1}>
                      {order.id}
                    </Text>
                    <Text style={styles.orderStatus}>
                      {t("pending", language)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.customerName,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("pharmacist", language)} •{" "}
                    {order.customerName ?? order.sellerName}
                  </Text>
                  <View
                    style={[
                      styles.orderFooter,
                      { flexDirection: isArabic ? "row-reverse" : "row" },
                    ]}
                  >
                    <View>
                      <Text
                        style={[
                          styles.orderMeta,
                          { textAlign, writingDirection: textDirection },
                        ]}
                      >
                        {formatDate(order.createdAt)}
                      </Text>
                      <Text
                        style={[
                          styles.orderMeta,
                          { textAlign, writingDirection: textDirection },
                        ]}
                      >
                        {order.totalItems} {t("itemsLabel", language)}
                      </Text>
                    </View>
                    <Text style={styles.orderTotal}>
                      {order.totalPrice.toFixed(2)} {currency}
                    </Text>
                  </View>
                </View>
              ))}
              <TouchableOpacity
                style={styles.viewAllButton}
                disabled
                activeOpacity={1}
              >
                <Text style={styles.viewAllText}>{t("viewAll", language)}</Text>
                <Text
                  style={[
                    styles.viewAllStatus,
                    { writingDirection: textDirection },
                  ]}
                >
                  {t("comingSoon", language)}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
