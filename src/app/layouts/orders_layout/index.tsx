import {
  FlatList,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";

import { t, type LanguageCode } from "../../i18n";
import type { Order, OrderLineSnapshot } from "../../models/data_types";
import { useAppState } from "../../state/app_state";
import { useAuthState } from "../../state/auth_state";
import styles from "./styles";
import AppHeader from "../../components/app_header";

export default function OrdersLayout({
  language,
  onBack,
}: {
  language: LanguageCode;
  onBack: () => void;
}) {
  const { orders, ordersLoading, ordersError, refreshOrders, reorderOrder, cancelOrder } =
    useAppState();
  const { user } = useAuthState();
  const [tab, setTab] = useState<
    "all" | "pending" | "confirmed" | "rejected" | "completed" | "cancelled"
  >("all");
  const [reorderFeedback, setReorderFeedback] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState('');
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  const currency = t("currencyEGP", language);

  useEffect(() => {
    if (orders.length === 0 && !ordersLoading && !ordersError)
      void refreshOrders();
  }, []);
  const ownOrders = useMemo(
    () => orders.filter((order) => order.pharmacistId === user?.id),
    [orders, user?.id],
  );
  const filtered =
    tab === "all"
      ? ownOrders
      : ownOrders.filter((order) => order.status === tab);
  const selectedOrder = selectedOrderId
    ? ownOrders.find((order) => order.id === selectedOrderId)
    : undefined;

  const statusLabel = (status: string) =>
    t(status as "pending" | "confirmed" | "rejected" | "completed" | "cancelled", language);

  if (selectedOrder) {
    const groups = new Map<
      string,
      {
        name: string;
        type: "store" | "manufacturer";
        lines: OrderLineSnapshot[];
      }
    >();
    for (const line of selectedOrder.items) {
      const key = `${line.sellerType}-${line.sellerId}`;
      const existing = groups.get(key);
      if (existing) existing.lines.push(line);
      else
        groups.set(key, {
          name: line.sellerName,
          type: line.sellerType,
          lines: [line],
        });
    }
    const timelineSteps = [
      { label: t("orderPlacedTimeline", language), active: true },
      {
        label: t("pendingReviewTimeline", language),
        active:
          selectedOrder.status === "pending" ||
          selectedOrder.status === "confirmed" ||
          selectedOrder.status === "completed" ||
          selectedOrder.status === "rejected" ||
          selectedOrder.status === "cancelled",
      },
      {
        label:
          selectedOrder.status === "rejected"
            ? t("rejectedTimeline", language)
            : selectedOrder.status === "cancelled"
              ? t("cancelled", language)
              : t("confirmed", language),
        active:
          selectedOrder.status === "confirmed" ||
          selectedOrder.status === "rejected" ||
          selectedOrder.status === "cancelled" ||
          selectedOrder.status === "completed",
      },
      {
        label: t("completedTimeline", language),
        active: selectedOrder.status === "completed",
      },
    ];

    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <AppHeader
          title={t("orderDetails", language)}
          language={language}
          onBack={() => setSelectedOrderId(null)}
        />
        <ScrollView contentContainerStyle={styles.detailList}>
          <View style={styles.detailCard}>
            <Text style={styles.orderId}>{selectedOrder.id}</Text>
            <Text style={styles.status}>
              {statusLabel(selectedOrder.status)}
            </Text>
            <Text
              style={[
                styles.meta,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {selectedOrder.createdAt}
            </Text>
            {selectedOrder.completedAt ? (
              <Text
                style={[
                  styles.meta,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("completedColon", language)}{" "}
                {formatDate(selectedOrder.completedAt)}
              </Text>
            ) : null}
            <Text style={styles.total}>
              {selectedOrder.totalPrice.toFixed(2)} {currency}
            </Text>
            {selectedOrder.rejectionReason ? (
              <View style={styles.reasonBox}>
                <Text
                  style={[
                    styles.reasonLabel,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {t("rejectionReason", language)}
                </Text>
                <Text
                  style={[
                    styles.reasonText,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {selectedOrder.rejectionReason}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.timeline}>
            {timelineSteps.map((step, index) => (
              <View
                key={index}
                style={[
                  styles.timelineStep,
                  step.active && styles.timelineStepActive,
                ]}
              >
                <View
                  style={[
                    styles.timelineBullet,
                    step.active && styles.timelineBulletActive,
                  ]}
                />
                <Text
                  style={[
                    styles.timelineLabel,
                    step.active && styles.timelineLabelActive,
                    { writingDirection: textDirection },
                  ]}
                >
                  {step.label}
                </Text>
              </View>
            ))}
          </View>
          {reorderFeedback ? (
            <View style={styles.reorderFeedbackBox}>
              <Text
                style={[
                  styles.reorderFeedbackText,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {reorderFeedback}
              </Text>
            </View>
          ) : null}
          {Array.from(groups.values()).map((group) => {
            const subtotal = group.lines.reduce(
              (sum, line) => sum + line.lineTotal,
              0,
            );
            return (
              <View
                key={`${group.type}-${group.lines[0].sellerId}`}
                style={styles.providerCard}
              >
                <View
                  style={[
                    styles.providerHeader,
                    { flexDirection: isArabic ? "row-reverse" : "row" },
                  ]}
                >
                  <View>
                    <Text
                      style={[
                        styles.store,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {group.name}
                    </Text>
                    <Text
                      style={[
                        styles.meta,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {group.type === "store"
                        ? t("store", language)
                        : t("manufacturer", language)}
                    </Text>
                  </View>
                  <Text style={styles.total}>
                    {subtotal.toFixed(2)} {currency}
                  </Text>
                </View>
                {group.lines.map((line) => (
                  <View
                    key={`${line.productId}-${line.sellerId}`}
                    style={styles.line}
                  >
                    <Text
                      style={[
                        styles.store,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {line.productName}
                    </Text>
                    <Text
                      style={[
                        styles.meta,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {t("dosageColon", language)}:{" "}
                      {line.dosage ?? t("naLabel", language)} •{" "}
                      {t("quantityColon", language)}: {line.quantity}
                    </Text>
                    <Text
                      style={[
                        styles.meta,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {t("consumerColon", language)}:{" "}
                      {(line.consumerPrice ?? line.unitPrice).toFixed(2)}{" "}
                      {currency} • {t("discount", language)}:{" "}
                      {line.discountPercentage}%
                    </Text>
                    <Text
                      style={[
                        styles.meta,
                        { textAlign, writingDirection: textDirection },
                      ]}
                    >
                      {t("pharmacistPriceLabel", language)}:{" "}
                      {(
                        line.pharmacyPriceAfterDiscount ?? line.unitPrice
                      ).toFixed(2)}{" "}
                      {currency}
                    </Text>
                    <Text style={styles.total}>
                      {line.lineTotal.toFixed(2)} {currency}
                    </Text>
                  </View>
                ))}
              </View>
            );
          })}
          {selectedOrder.status === 'pending' ? (
            <TouchableOpacity
              style={styles.cancelOrderButton}
              disabled={cancelSubmitting}
              onPress={() => { setCancelFeedback(''); setCancelVisible(true); }}
            >
              <Text style={styles.cancelOrderText}>{t('cancel', language)}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.reorderButton}
            onPress={async () => {
              try {
                const report = await reorderOrder(selectedOrder.id);
                const details: string[] = [];
                if (report.added.length)
                  details.push(
                    `${t("reorderAddedSummary", language)}: ${report.added.map((item) => `${item.productName} × ${item.quantity}`).join(", ")}`,
                  );
                if (report.limited.length)
                  details.push(
                    `${t("reorderLimitedSummary", language)}: ${report.limited.map((item) => `${item.productName} (${t("reorderRequested", language)} ${item.requested}, ${t("reorderAdded", language)} ${item.added}, ${t("reorderStock", language)} ${item.available})`).join(", ")}`,
                  );
                if (report.skipped.length)
                  details.push(
                    `${t("reorderSkippedSummary", language)}: ${report.skipped.map((item) => `${item.productName} — ${getReorderSkipReason(item.reason, language)}`).join(", ")}`,
                  );
                setReorderFeedback(
                  details.join("\n") || t("reorderNoItems", language),
                );
              } catch {
                setReorderFeedback(t("reorderNoItems", language));
              }
            }}
          >
            <Text style={styles.reorderText}>{t("reorder", language)}</Text>
          </TouchableOpacity>
        </ScrollView>
        <Modal visible={cancelVisible} transparent animationType="fade" onRequestClose={() => { if (!cancelSubmitting) setCancelVisible(false); }}>
          <View style={styles.cancelModalBackdrop}>
            <View style={styles.cancelModalCard}>
              <Text style={[styles.cancelModalTitle, { textAlign, writingDirection: textDirection }]}>{t('cancel', language)}</Text>
              {cancelFeedback ? <Text style={[styles.cancelModalText, { textAlign, writingDirection: textDirection }]}>{cancelFeedback}</Text> : null}
              <View style={[styles.cancelModalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}> 
                <TouchableOpacity style={styles.cancelModalSecondary} disabled={cancelSubmitting} onPress={() => setCancelVisible(false)}>
                  <Text style={styles.cancelModalSecondaryText}>{t('cancel', language)}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelModalPrimary}
                  disabled={cancelSubmitting}
                  onPress={async () => {
                    if (cancelSubmitting) return;
                    setCancelSubmitting(true);
                    setCancelFeedback('');
                    const result = await cancelOrder(selectedOrder.id);
                    setCancelSubmitting(false);
                    if (result.success) {
                      setCancelVisible(false);
                      await refreshOrders();
                    } else {
                      setCancelFeedback(result.errors[0] ?? t('unableLoadOrderFallback', language));
                    }
                  }}
                >
                  <Text style={styles.cancelModalPrimaryText}>{cancelSubmitting ? t('saving', language) : t('confirm', language)}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  if (ordersLoading)
    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <Text
          style={[
            styles.emptyState,
            { textAlign, writingDirection: textDirection },
          ]}
        >
          {t("loading", language)}
        </Text>
      </View>
    );
  if (ordersError)
    return (
      <View style={[styles.container, { direction: textDirection }]}>
        <Text
          style={[
            styles.emptyState,
            { textAlign, writingDirection: textDirection },
          ]}
        >
          {t("unableLoadOrdersFallback", language)}
        </Text>
        <TouchableOpacity
          style={styles.reorderButton}
          onPress={() => void refreshOrders()}
        >
          <Text style={styles.reorderText}>{t("retry", language)}</Text>
        </TouchableOpacity>
      </View>
    );

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View
        style={[
          styles.filterBar,
          { flexDirection: isArabic ? "row-reverse" : "row" },
        ]}
      >
        <ScrollView
          style={styles.filterScroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.tabs,
            { flexDirection: isArabic ? "row-reverse" : "row" },
          ]}
        >
          {(
            ["all", "pending", "confirmed", "rejected", "completed", "cancelled"] as const
          ).toReversed().map((status) => (
            <TouchableOpacity
              key={status}
              activeOpacity={0.8}
              onPress={() =>
                setTab((current) => (current === status ? "all" : status))
              }
              style={[styles.tab, tab === status && styles.tabActive]}
            >
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.tabText,
                  tab === status && styles.tabTextActive,
                  { writingDirection: textDirection },
                ]}
              >
                {status === "all" ? t("all", language) : statusLabel(status)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(item: Order) => item.id}
        contentContainerStyle={styles.list}
        refreshing={ordersLoading}
        onRefresh={() => void refreshOrders()}
        ListEmptyComponent={
          <Text
            style={[
              styles.emptyState,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {t("noOrdersSection", language)}
          </Text>
        }
        renderItem={({ item }: { item: Order }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => setSelectedOrderId(item.id)}
          >
            <View
              style={[
                styles.cardHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <Text style={styles.orderId}>{item.id}</Text>
              <Text style={styles.status}>{statusLabel(item.status)}</Text>
            </View>
            <Text
              style={[
                styles.meta,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {item.createdAt}
            </Text>
            <Text
              style={[
                styles.meta,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {item.items.length}{" "}
              {t("medicineCount", language, { count: item.items.length })} •{" "}
              {item.totalItems}{" "}
              {t("unitCount", language, { count: item.totalItems })}
            </Text>
            <Text style={styles.total}>
              {item.totalPrice.toFixed(2)} {currency}
            </Text>
            {item.status === 'rejected' && item.rejectionReason ? (
              <Text style={[styles.reasonText, { textAlign, writingDirection: textDirection }]}>{t('rejectionReason', language)}: {item.rejectionReason}</Text>
            ) : null}
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

function formatDate(date: string) {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString();
}
function getReorderSkipReason(reason: string, language: "en" | "ar") {
  if (reason === "Order not found or access is not permitted")
    return t("orderNotFound", language);
  if (reason === "Product no longer exists")
    return t("productNotFound", language);
  if (reason === "Product is inactive or out of stock")
    return t("outOfStock", language);
  if (reason === "Store is inactive")
    return `${t("store", language)} — ${t("inactive", language)}`;
  if (reason === "Manufacturer is inactive")
    return `${t("manufacturer", language)} — ${t("inactive", language)}`;
  return t("reorderNoItems", language);
}
