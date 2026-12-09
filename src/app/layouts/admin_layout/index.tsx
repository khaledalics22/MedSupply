import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useEffect, useState } from "react";

import { authService } from "../../models/auth_service";
import { useAuthState } from "../../state/auth_state";
import { t } from "../../i18n";
import { useAppState } from "../../state/app_state";
import styles from "./styles";
import { getStockStatus } from "../../models/database";
import { supabase } from "../../../lib/supabase";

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
    status?: "pending" | "confirmed" | "rejected" | "completed" | "cancelled",
  ) => void;
  onProductOverview: () => void;
  onLowStockOverview: () => void;
  onPharmacists: (
    status?: "all" | "pending" | "approved" | "rejected" | "inactive",
  ) => void;
  onProfile: () => void;
}) {
  const { user, logout } = useAuthState();
  const { language } = useAppState();
  const [pharmacists, setPharmacists] = useState<import("../../models/auth").User[]>([]);
  const [providerCounts, setProviderCounts] = useState({ totalStores: 0, activeStores: 0, totalManufacturers: 0, activeManufacturers: 0 });
  const [productCounts, setProductCounts] = useState({ listings: 0, active: 0, lowStock: 0, outOfStock: 0 });
  const [orderCounts, setOrderCounts] = useState({ pending: 0, confirmed: 0, rejected: 0, completed: 0, cancelled: 0 });
  const [pendingPreview, setPendingPreview] = useState<Array<{ id: string; customerName?: string; createdAt: string; totalItems: number; totalPrice: number }>>([]);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState(false);
  const [dashboardRefresh, setDashboardRefresh] = useState(0);
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  const currency = t("currencyEGP", language);

  const activeStores = providerCounts.activeStores;
  const activeManufacturers = providerCounts.activeManufacturers;
  const activeProducts = productCounts.active;
  const lowStockProducts = productCounts.lowStock;
  const outOfStockProducts = productCounts.outOfStock;
  const pendingOrderCount = orderCounts.pending;
  const confirmedOrderCount = orderCounts.confirmed;
  const rejectedOrderCount = orderCounts.rejected;
  const completedOrderCount = orderCounts.completed;
  const pendingOrders = pendingPreview;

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
        if (!supabase) throw new Error("Supabase is not configured.");

        const [pharmacistItems, providerResult, offerResult, productResult, orderResult, pendingResult] = await Promise.all([
          authService.getPharmacists(),
          supabase.from("providers").select("provider_type,status,deleted_at"),
          supabase.from("product_offers").select("is_available,stock_quantity"),
          supabase.from("products").select("id", { count: "exact", head: true }),
          supabase.from("orders").select("status"),
          supabase.from("orders").select("id,created_at,total,pharmacist_id,profiles:pharmacist_id(full_name,pharmacy_name),order_items(quantity)").eq("status", "pending").order("created_at", { ascending: false }).limit(3),
        ]);

        if (providerResult.error) throw new Error(`${providerResult.error.code ?? "DB_ERROR"}: ${providerResult.error.message}`);
        if (offerResult.error) throw new Error(`${offerResult.error.code ?? "DB_ERROR"}: ${offerResult.error.message}`);
        if (productResult.error) throw new Error(`${productResult.error.code ?? "DB_ERROR"}: ${productResult.error.message}`);
        if (orderResult.error) throw new Error(`${orderResult.error.code ?? "DB_ERROR"}: ${orderResult.error.message}`);
        if (pendingResult.error) throw new Error(`${pendingResult.error.code ?? "DB_ERROR"}: ${pendingResult.error.message}`);

        if (!active) return;

        const providers = providerResult.data ?? [];
        setProviderCounts({
          totalStores: providers.filter((row) => row.provider_type === "store" && row.deleted_at == null).length,
          activeStores: providers.filter((row) => row.provider_type === "store" && row.status === "active" && row.deleted_at == null).length,
          totalManufacturers: providers.filter((row) => row.provider_type === "manufacturer" && row.deleted_at == null).length,
          activeManufacturers: providers.filter((row) => row.provider_type === "manufacturer" && row.status === "active" && row.deleted_at == null).length,
        });

        const offers = offerResult.data ?? [];
        setProductCounts({
          listings: productResult.count ?? 0,
          active: offers.filter((row) => row.is_available && row.stock_quantity > 0).length,
          lowStock: offers.filter((row) => getStockStatus(Number(row.stock_quantity), Boolean(row.is_available)) === "low_stock").length,
          outOfStock: offers.filter((row) => getStockStatus(Number(row.stock_quantity), Boolean(row.is_available)) === "out_of_stock").length,
        });

        setPharmacists(pharmacistItems);

        const statuses = (orderResult.data ?? []).map((row) => String(row.status));
        setOrderCounts({
          pending: statuses.filter((status) => status === "pending").length,
          confirmed: statuses.filter((status) => status === "confirmed").length,
          rejected: statuses.filter((status) => status === "rejected").length,
          completed: statuses.filter((status) => status === "completed").length,
          cancelled: statuses.filter((status) => status === "cancelled").length,
        });

        const previews = (pendingResult.data ?? []).map((row) => {
          const profileData = row.profiles as unknown;
          const profile = Array.isArray(profileData)
            ? profileData[0] as Record<string, unknown> | undefined
            : profileData as Record<string, unknown> | undefined;
          const itemRows = Array.isArray(row.order_items) ? row.order_items as Array<Record<string, unknown>> : [];
          return {
            id: String(row.id),
            customerName: profile?.full_name ? String(profile.full_name) : undefined,
            createdAt: String(row.created_at ?? ""),
            totalItems: itemRows.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0),
            totalPrice: Number(row.total ?? 0),
          };
        });
        setPendingPreview(previews);
      } catch {
        if (active) setDashboardError(true);
      } finally {
        if (active) setDashboardLoading(false);
      }
    };
    void loadDashboard();
    return () => { active = false; };
  }, [dashboardRefresh]);

  const pharmacistCounts = {
    total: pharmacists.length,
    pending: pharmacists.filter((pharmacist) => pharmacist.accountStatus === "pending").length,
    approved: pharmacists.filter((pharmacist) => pharmacist.accountStatus === "approved").length,
    rejected: pharmacists.filter((pharmacist) => pharmacist.accountStatus === "rejected").length,
    inactive: pharmacists.filter((pharmacist) => pharmacist.accountStatus === "inactive").length,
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
            onPress={() => onPharmacists("approved")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("activePharmacists", language)}
              count={pharmacistCounts.approved}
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
              count={providerCounts.totalStores}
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
              count={providerCounts.activeStores}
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
              count={providerCounts.totalManufacturers}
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
              count={providerCounts.activeManufacturers}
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
              count={productCounts.listings}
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
            onPress={() => onManageOrders("confirmed")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("approvedOrders", language)}
              count={confirmedOrderCount}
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
                    {order.customerName}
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
