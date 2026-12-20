import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { iocContainer } from '../models/ioc_container';

const activeDeviceKey = (scope: string) => `medsupply.push-device:${scope}`;
const activeTokenKey = (scope: string) => `medsupply.push-token:${scope}`;

export type PushRegistrationRole = 'admin' | 'pharmacist';

export function configureForegroundNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function registerPushNotificationsForAccount(
  accountId: string,
  role: PushRegistrationRole,
): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('medsupply-default', {
        name: 'MedSupply notifications',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#208AEF',
      });
    }

    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== 'granted') return null;

    const easProjectId = Constants.easConfig?.projectId
      ?? Constants.expoConfig?.extra?.eas?.projectId;
    if (!easProjectId) {
      if (__DEV__) console.warn('[push] EAS project ID is missing; Expo push token registration cannot start');
      return null;
    }

    const token = await Notifications.getExpoPushTokenAsync({ projectId: easProjectId });

    const scope = `${role}:${accountId}`;
    const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other';

    const device = await iocContainer
      .getDatabase()
      .registerPushDeviceAsync(token.data, platform, `${Platform.OS}-${accountId}`);

    await AsyncStorage.setItem(activeDeviceKey(scope), device.id);
    await AsyncStorage.setItem(activeTokenKey(scope), token.data);
    if (__DEV__) console.log('[push] registered', { role, accountId, platform, deviceId: device.id });
    return device.id;
  } catch (error) {
    if (__DEV__) {
      console.warn('[push] registration failed', error instanceof Error ? error.message : String(error));
    }
    return null;
  }
}

export async function deactivatePushNotificationsForAccount(
  accountId: string,
  role: PushRegistrationRole,
): Promise<void> {
  const scope = `${role}:${accountId}`;
  const deviceId = await AsyncStorage.getItem(activeDeviceKey(scope));
  if (!deviceId) return;

  try {
    await iocContainer.getDatabase().deactivatePushDeviceAsync(deviceId);
  } catch (error) {
    if (__DEV__) {
      console.warn('[push] deactivation failed', error instanceof Error ? error.message : String(error));
    }
  } finally {
    await AsyncStorage.removeItem(activeDeviceKey(scope));
  }
}

export function subscribePushTokenChanges(callback: (token: string) => void) {
  return Notifications.addPushTokenListener((token) => callback(token.data));
}
