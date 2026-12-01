import { FlatList, Text, TouchableOpacity, View } from 'react-native';

import AppHeader from '../../components/app_header';
import { t, type LanguageCode } from '../../i18n';
import { useAppState } from '../../state/app_state';
import styles from './styles';

export default function NotificationsLayout({ language, onBack }: { language: LanguageCode; onBack: () => void }) {
  const { notifications, unreadNotifications, markNotificationRead } = useAppState();
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  const getTimestamp = (createdAt: string) => {
    if (createdAt === '2h ago') return t('twoHoursAgo', language);
    if (createdAt === '1d ago') return t('oneDayAgo', language);
    if (createdAt === '2d ago') return t('twoDaysAgo', language);
    return createdAt;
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

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => markNotificationRead(item.id)}
            style={[styles.card, item.read && styles.cardRead]}>
            <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('notifications', language)}</Text>
            <Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{item.id === 'n-1' ? t('flashSaleTitle', language) : item.id === 'n-2' ? t('orderUpdateTitle', language) : t('newOfferTitle', language)}</Text>
            <Text style={[styles.message, { textAlign, writingDirection: textDirection }]}>{item.id === 'n-1' ? t('flashSaleMessage', language) : item.id === 'n-2' ? t('orderUpdateMessage', language) : t('newOfferMessage', language)}</Text>
            <Text style={[styles.meta, { textAlign, writingDirection: textDirection }]}>{getTimestamp(item.createdAt)}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
