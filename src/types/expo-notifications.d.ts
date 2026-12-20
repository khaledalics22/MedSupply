declare module 'expo-notifications' {
  export type PermissionStatus = 'undetermined' | 'denied' | 'granted';
  export interface NotificationPermissionsStatus { status: PermissionStatus }
  export interface ExpoPushToken { data: string }
  export interface NotificationHandler {
    handleNotification: () => Promise<{ shouldShowAlert: boolean; shouldPlaySound: boolean; shouldSetBadge: boolean }>;
  }
  export const AndroidImportance: { MAX: number };
  export function setNotificationHandler(handler: NotificationHandler): void;
  export function getPermissionsAsync(): Promise<NotificationPermissionsStatus>;
  export function requestPermissionsAsync(): Promise<NotificationPermissionsStatus>;
  export function getExpoPushTokenAsync(options?: { projectId?: string }): Promise<ExpoPushToken>;
  export function setNotificationChannelAsync(name: string, options: Record<string, unknown>): Promise<void>;
  export function addPushTokenListener(callback: (token: ExpoPushToken) => void): { remove(): void };
  export function addNotificationResponseReceivedListener(callback: (response: unknown) => void): { remove(): void };
}
