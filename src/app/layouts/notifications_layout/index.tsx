import { ActivityIndicator, FlatList, RefreshControl, Text, TouchableOpacity, View } from 'react-native';

import AppHeader from '../../components/app_header';
import { t, type LanguageCode } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { resolveNotificationPresentation, type NotificationNavigation } from '../../utils/notification_presentation';
import styles from './styles';

export default function NotificationsLayout({
  language,
  onBack,
  role,
  onNavigate,
}: {
  language: LanguageCode;
  onBack: () => void;
  role: 'admin' | 'pharmacist';
  onNavigate?: (destination: NotificationNavigation) => void;
}) {
  const {
    notifications,
    unreadNotifications,
    notificationsLoading,
    notificationsLoadingMore,
    notificationsError,
    notificationsHasMore,
    refreshNotifications,
    loadMoreNotifications,
    markNotificationRead,
  } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const formatTimestamp = (createdAt: string) => {
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) return createdAt;
    return date.toLocaleString(undefined, isArabic
      ? { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };

  return (
    <View style={[styles.container, { direction: isArabic ? 'rtl' : 'ltr' }]}>
      <AppHeader
        title={t('notifications', language)}
        onBack={onBack}
        language={language}
        notificationsCount={unreadNotifications}
        onNotificationsPress={onBack}
      />

      {notificationsLoading && notifications.length === 0 ? (
        <View style={styles.emptyState}>
          <ActivityIndicator color="#208AEF" />
          <Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('loading', language)}</Text>
        </View>
      ) : notificationsError && notifications.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('notifications', language)}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => void refreshNotifications()}>
            <Text style={styles.retryText}>{t('retry', language)}</Text>
          </TouchableOpacity>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={[styles.emptyTitle, { textAlign, writingDirection: textDirection }]}>{t('notifications', language)}</Text>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={notificationsLoading} onRefresh={() => void refreshNotifications()} />}
          onEndReached={() => {
            if (notificationsHasMore) void loadMoreNotifications();
          }}
          onEndReachedThreshold={0.35}
          renderItem={({ item }) => {
            const presentation = resolveNotificationPresentation(item, role, language);
            const title = t(presentation.titleKey as any, language);
            const message = t(presentation.messageKey as any, language);
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  if (!item.readAt) void markNotificationRead(item.id).catch(() => undefined);
                  if (presentation.navigation && onNavigate) onNavigate(presentation.navigation);
                }}
                style={[styles.card, item.readAt && styles.cardRead]}>
                <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{title}</Text>
                <Text style={[styles.message, { textAlign, writingDirection: textDirection }]}>{message}</Text>
                <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{formatTimestamp(item.createdAt)}</Text>
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={undefined}
        />
      )}
    </View>
  );
}
