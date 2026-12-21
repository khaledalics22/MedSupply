import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { iocContainer } from '../models/ioc_container';

const activeDeviceKey = (scope: string) => `medsupply.push-device:${scope}`;
const activeTokenKey = (scope: string) => `medsupply.push-token:${scope}`;
const registrationInFlight = new Map<string, Promise<string | null>>();
const lastRegistered = new Map<string, { token: string; deviceId: string }>();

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
  const scope = `${role}:${accountId}`;
  const existing = registrationInFlight.get(scope);
  if (existing) {
    console.log('[push] registration triggered; skipped duplicate', { role, reason: 'registration already in flight' });
    return existing;
  }

  console.log('[push] registration triggered', { role, platform: Platform.OS });

  if (Platform.OS === 'web') {
    console.log('[push] registration skipped', { role, reason: 'web platform' });
    return null;
  }

  const operation = (async (): Promise<string | null> => {
    try {
      if (Platform.OS === 'android') {
        try {
          await Notifications.setNotificationChannelAsync('medsupply-default', {
            name: 'MedSupply notifications',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#208AEF',
          });
        } catch (error) {
          console.warn('[push] Android channel setup failed', { role, reason: safeDiagnosticError(error) });
        }
      }

      let permission: Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;
      try {
        permission = await Notifications.getPermissionsAsync();
        console.log('[push] permission result', { role, status: permission.status });
        if (permission.status !== 'granted') {
          permission = await Notifications.requestPermissionsAsync();
          console.log('[push] permission request result', { role, status: permission.status });
        }
      } catch (error) {
        console.warn('[push] permission check failed', { role, reason: safeDiagnosticError(error) });
        return null;
      }
      if (permission.status !== 'granted') {
        console.log('[push] registration skipped', { role, reason: 'notification permission not granted' });
        return null;
      }

      const easProjectId = Constants.easConfig?.projectId
        ?? Constants.expoConfig?.extra?.eas?.projectId;
      if (!easProjectId) {
        console.warn('[push] registration skipped', { role, reason: 'EAS project ID missing' });
        return null;
      }

      let token: Awaited<ReturnType<typeof Notifications.getExpoPushTokenAsync>>;
      try {
        token = await Notifications.getExpoPushTokenAsync({ projectId: easProjectId });
      } catch (error) {
        console.warn('[push] Expo push token acquisition failed', { role, reason: safeDiagnosticError(error) });
        return null;
      }

      if (!token?.data) {
        console.warn('[push] Expo push token acquisition failed', { role, reason: 'empty token result' });
        return null;
      }
      console.log('[push] Expo push token acquired', { role, platform: Platform.OS });

      const previouslyRegistered = lastRegistered.get(scope);
      if (previouslyRegistered?.token === token.data) {
        console.log('[push] RPC skipped duplicate', { role, reason: 'same account and token already registered in this process' });
        return previouslyRegistered.deviceId;
      }

      const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other';
      console.log('[push] RPC started', { role, rpc: 'register_push_device', platform });

      const device = await iocContainer
        .getDatabase()
        .registerPushDeviceAsync(token.data, platform, `${Platform.OS}-${accountId}`);

      lastRegistered.set(scope, { token: token.data, deviceId: device.id });
      await AsyncStorage.setItem(activeDeviceKey(scope), device.id);
      await AsyncStorage.setItem(activeTokenKey(scope), token.data);
      console.log('[push] RPC succeeded', { role, rpc: 'register_push_device', platform, deviceId: device.id });
      return device.id;
    } catch (error) {
      console.warn('[push] RPC failed', {
        role,
        rpc: 'register_push_device',
        reason: safeDiagnosticError(error),
      });
      return null;
    }
  })();

  registrationInFlight.set(scope, operation);
  void operation.finally(() => {
    if (registrationInFlight.get(scope) === operation) registrationInFlight.delete(scope);
  });
  return operation;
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

function safeDiagnosticError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'unknown');
  return raw
    .replace(/(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]/gi, '[push-token-redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-ZaZ0-9_-]+/g, '[token-redacted]')
    .slice(0, 180);
}
