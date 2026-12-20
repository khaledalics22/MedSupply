import type { LanguageCode } from '../i18n';
import type { NotificationEntityType, NotificationRecord } from '../models/data_types';

export type NotificationNavigation = {
  entityType: NotificationEntityType;
  entityId: string;
};

export type NotificationPresentation = {
  titleKey: string;
  messageKey: string;
  navigation?: NotificationNavigation;
};

const ADMIN_PRESENTATION: Record<string, { titleKey: string; messageKey: string }> = {
  pharmacist_pending: { titleKey: 'notificationPharmacistPendingTitle', messageKey: 'notificationPharmacistPendingMessage' },
  order_pending: { titleKey: 'notificationOrderPendingTitle', messageKey: 'notificationOrderPendingMessage' },
  offer_low_stock: { titleKey: 'notificationOfferLowStockTitle', messageKey: 'notificationOfferLowStockMessage' },
  offer_out_of_stock: { titleKey: 'notificationOfferOutOfStockTitle', messageKey: 'notificationOfferOutOfStockMessage' },
};

const PHARMACIST_PRESENTATION: Record<string, { titleKey: string; messageKey: string }> = {
  order_confirmed: { titleKey: 'notificationOrderConfirmedTitle', messageKey: 'notificationOrderConfirmedMessage' },
  order_rejected: { titleKey: 'notificationOrderRejectedTitle', messageKey: 'notificationOrderRejectedMessage' },
  order_completed: { titleKey: 'notificationOrderCompletedTitle', messageKey: 'notificationOrderCompletedMessage' },
  offer_invalidation: { titleKey: 'notificationOfferChangedTitle', messageKey: 'notificationOfferChangedMessage' },
};

export function resolveNotificationPresentation(
  notification: NotificationRecord,
  role: 'admin' | 'pharmacist',
  _language?: LanguageCode,
): NotificationPresentation {
  const map = role === 'admin' ? ADMIN_PRESENTATION : PHARMACIST_PRESENTATION;
  const presentation = map[notification.eventType];
  const destination = notification.entityType && notification.entityId
    ? { entityType: notification.entityType, entityId: notification.entityId }
    : undefined;

  return {
    titleKey: presentation?.titleKey ?? 'notifications',
    messageKey: presentation?.messageKey ?? 'notificationGenericMessage',
    navigation: destination,
  };
}
