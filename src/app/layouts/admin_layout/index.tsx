import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useEffect, useState } from "react";

import { useAuthState } from "../../state/auth_state";
import { t } from "../../i18n";
import { useAppState } from "../../state/app_state";
import { useLazyLayoutCache } from "../../state/layout_cache";
import styles from "./styles";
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
  onManageOrders,
  onPharmacists,
  onProfile,
  onProviderManagement,
  onProductListings,
  onOffers,
  onImportFromExcel,
  onOrderSelected,
  onNotifications,
  unreadNotifications,
}: {
  onManageOrders: (
    status?: "all" | "pending" | "confirmed" | "rejected" | "completed" | "cancelled",
  ) => void;
  onPharmacists: (
    status?: "all" | "pending" | "approved" | "rejected" | "inactive",
  ) => void;
  onProfile: () => void;
  onProviderManagement: () => void;
  onProductListings: () => void;
  onOffers: () => void;
  onImportFromExcel: () => void;
  onOrderSelected: (orderId: string) => void;
  onNotifications: () => void;
  unreadNotifications: number;
}) {
  const { user } = useAuthState();
  const { language } = useAppState();
  const [pharmacistCounts, setPharmacistCounts] = useState({ total: 0, pending: 0 });
  const [providerCount, setProviderCount] = useState(0);
  const [productCount, setProductCount] = useState(0);
  const [offerCount, setOfferCount] = useState(0);
  const [orderCounts, setOrderCounts] = useState({ pending: 0, total: 0 });
  const [pendingPreview, setPendingPreview] = useState<Array<{ id: string; customerName?: string; createdAt: string; totalItems: number; totalPrice: number }>>([]);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState(false);
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  const currency = t("currencyEGP", language);

  const accountScope = user ? `${user.role}:${user.id}` : 'anon';

  const dashboardCache = useLazyLayoutCache<{
    pharmacistCounts: { total: number; pending: number }; providerCount: number; productCount: number; offerCount: number;
    orderCounts: { pending: number; total: number }; pendingPreview: Array<{ id: string; customerName?: string; createdAt: string; totalItems: number; totalPrice: number }>;
  }>('admin:dashboard', async () => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const [pharmacistTotalResult, pharmacistPendingResult, providerResult, productResult, offerResult, orderTotalResult, orderPendingResult, pendingResult] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pharmacist'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pharmacist').eq('account_status', 'pending'),
      supabase.from('providers').select('id', { count: 'exact', head: true }).eq('status', 'active').is('deleted_at', null),
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('product_offers').select('provider_id,product_id', { count: 'exact', head: true }),
      supabase.from('orders').select('id', { count: 'exact', head: true }),
      supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('orders').select('id,created_at,total,pharmacist_id,profiles:pharmacist_id(full_name,pharmacy_name),order_items(quantity)').eq('status', 'pending').order('created_at', { ascending: false }).limit(3),
    ]);
    for (const result of [pharmacistTotalResult, pharmacistPendingResult, providerResult, productResult, offerResult, orderTotalResult, orderPendingResult, pendingResult]) {
      if (result.error) throw new Error(`${result.error.code ?? 'DB_ERROR'}: ${result.error.message}`);
    }
    const previews = (pendingResult.data ?? []).map((row) => {
      const profileData = row.profiles as unknown;
      const profile = Array.isArray(profileData) ? profileData[0] as Record<string, unknown> | undefined : profileData as Record<string, unknown> | undefined;
      const itemRows = Array.isArray(row.order_items) ? row.order_items as Array<Record<string, unknown>> : [];
      return { id: String(row.id), customerName: profile?.full_name ? String(profile.full_name) : undefined, createdAt: String(row.created_at ?? ''), totalItems: itemRows.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0), totalPrice: Number(row.total ?? 0) };
    });
    return {
      pharmacistCounts: { total: pharmacistTotalResult.count ?? 0, pending: pharmacistPendingResult.count ?? 0 },
      providerCount: providerResult.count ?? 0,
      productCount: productResult.count ?? 0,
      offerCount: offerResult.count ?? 0,
      orderCounts: { pending: orderPendingResult.count ?? 0, total: orderTotalResult.count ?? 0 },
      pendingPreview: previews,
    };
  }, { scope: accountScope, layoutId: 'admin:dashboard' });

  const pendingOrderCount = orderCounts.pending;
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

  useEffect(() => {
    setDashboardLoading(dashboardCache.loading);
    setDashboardError(dashboardCache.error);
    if (dashboardCache.data) {
      setPharmacistCounts(dashboardCache.data.pharmacistCounts);
      setProviderCount(dashboardCache.data.providerCount);
      setProductCount(dashboardCache.data.productCount);
      setOfferCount(dashboardCache.data.offerCount);
      setOrderCounts(dashboardCache.data.orderCounts);
      setPendingPreview(dashboardCache.data.pendingPreview);
    }
  }, [dashboardCache.loading, dashboardCache.error, dashboardCache.data]);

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
              style={styles.importButton}
              onPress={onImportFromExcel}
              accessibilityLabel={t("importFromExcel", language)}
              accessibilityRole="button"
            >
              <Ionicons name="document-text-outline" size={20} color="#208AEF" />
            </TouchableOpacity>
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
              style={styles.importButton}
              onPress={onImportFromExcel}
              accessibilityLabel={t("importFromExcel", language)}
              accessibilityRole="button"
            >
              <Ionicons name="document-text-outline" size={20} color="#208AEF" />
            </TouchableOpacity>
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
            onPress={dashboardCache.refresh}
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
            onPress={onNotifications}
            accessibilityLabel={t("notifications", language)}
            accessibilityRole="button"
          >
            <Ionicons name="notifications-outline" size={20} color="#FFFFFF" />
            {unreadNotifications > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>{unreadNotifications > 99 ? '99+' : unreadNotifications}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.importButton}
            onPress={onImportFromExcel}
            accessibilityLabel={t("importFromExcel", language)}
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={20} color="#208AEF" />
          </TouchableOpacity>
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
            onPress={onProviderManagement}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("totalProviders", language)}
              count={providerCount}
              icon="business-outline"
              color="#7C3AED"
              backgroundColor="#F3E8FF"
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
            onPress={() => onManageOrders("all")}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("totalOrders", language)}
              count={orderCounts.total}
              icon="receipt-outline"
              color="#4338CA"
              backgroundColor="#E0E7FF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onProductListings}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={t("productListings", language)}
              count={productCount}
              icon="pricetag-outline"
              color="#10B981"
              backgroundColor="#ECFDF5"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.summaryCardWrapper}
            onPress={onOffers}
            activeOpacity={0.8}
          >
            <SummaryCard
              label={language === "ar" ? "العروض" : "Offers"}
              count={offerCount}
              icon="star-outline"
              color="#FBBF24"
              backgroundColor="#FFFBEB"
            />
          </TouchableOpacity>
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
                <TouchableOpacity
                  key={order.id}
                  style={styles.orderCard}
                  onPress={() => onOrderSelected(order.id)}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.orderHeader,
                      { flexDirection: isArabic ? "row-reverse" : "row" },
                    ]}
                  >
                    <Text style={styles.orderId} numberOfLines={1}>{order.id}</Text>
                    <Text style={styles.orderStatus}>{t("pending", language)}</Text>
                  </View>
                  <Text
                    style={[styles.customerName, { textAlign, writingDirection: textDirection }]}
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
                        style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}
                      >
                        {formatDate(order.createdAt)}
                      </Text>
                      <Text
                        style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}
                      >
                        {order.totalItems} {t("itemsLabel", language)}
                      </Text>
                    </View>
                    <Text style={styles.orderTotal}>
                      {order.totalPrice.toFixed(2)} {currency}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.viewAllButton}
                onPress={() => onManageOrders("pending")}
                activeOpacity={0.8}
              >
                <Text style={styles.viewAllText}>{t("viewAll", language)}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
