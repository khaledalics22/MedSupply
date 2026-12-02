import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t, type LanguageCode } from "../../i18n";
import { useAppState } from '../../state/app_state';
import styles from "./styles";

type AppHeaderProps = {
  title?: string;
  language?: LanguageCode;
  onLanguageToggle?: () => void;
  notificationsCount?: number;
  onNotificationsPress?: () => void;
  onCartPress?: () => void;
  cartCount?: number;
  onBack?: () => void;
};

export default function AppHeader({
  title,
  language,
  onLanguageToggle,
  notificationsCount = 0,
  onNotificationsPress,
  onCartPress,
  cartCount = 0,
  onBack,
}: AppHeaderProps) {
  const appState = useAppState();
  const resolvedLanguage = language ?? appState.language;
  const insets = useSafeAreaInsets();
  const isArabic = resolvedLanguage === 'ar';

  return (
    <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row', paddingTop: insets.top + 14 }]}>
      <View style={[styles.headerRow, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
        {onBack && (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onBack}
            style={styles.backButton}
            accessibilityLabel={t('back', resolvedLanguage)}
          >
            <Ionicons name={isArabic ? 'arrow-forward' : 'arrow-back'} size={20} color="#FFFFFF" />
          </TouchableOpacity>
        )}
        {title && <Text style={styles.title}>{title}</Text>}
      </View>
      <View style={styles.headerActions}>
        {onLanguageToggle && (
          <TouchableOpacity
            style={styles.languageButton}
            onPress={onLanguageToggle}
            activeOpacity={0.8}
            accessibilityLabel={t('language', resolvedLanguage)}
          >
            <Text style={styles.languageButtonText}>
              {resolvedLanguage === "en" ? "AR" : "EN"}
            </Text>
          </TouchableOpacity>
        )}

        {onNotificationsPress && (
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={onNotificationsPress}
            activeOpacity={0.8}
            accessibilityLabel={t('notifications', resolvedLanguage)}
          >
            <Ionicons name="notifications-outline" size={20} color="#FFFFFF" />
            {notificationsCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{notificationsCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {onCartPress && (
          <TouchableOpacity
            style={styles.cartButton}
            onPress={onCartPress}
            activeOpacity={0.8}
            accessibilityLabel={t('cartItems', resolvedLanguage, { count: cartCount })}
          >
            <Ionicons name="cart-outline" size={20} color="#FFFFFF" />
            {cartCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{cartCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
