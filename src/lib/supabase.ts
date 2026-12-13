import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseConnectionResult = {
  success: boolean;
  message: string;
  status?: number;
};

const supabaseUrl = 'https://hrebuxetwdknhvbrohla.supabase.co';
const supabaseKey = 'sb_publishable_9Jq-7jvCVaRw7YNRqQK9Kw_vfMPa0Mx';

function missingConfiguration(): string[] {
  const missing: string[] = [];
  if (!supabaseUrl) missing.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!supabaseKey) missing.push('EXPO_PUBLIC_SUPABASE_ANON_KEY');
  return missing;
}

export function getSupabaseConfigurationError(): string | null {
  const missing = missingConfiguration();
  if (missing.length === 0) return null;
  return `Missing Supabase configuration: ${missing.join(', ')}. Add them to MedSupply/.env (see .env.example).`;
}

const configurationError = getSupabaseConfigurationError();

if (!supabaseUrl || !supabaseKey) {
  if (__DEV__) {
    console.error(configurationError);
  }
}

function createSupabaseClient(): SupabaseClient {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error(configurationError ?? 'Invalid Supabase configuration.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw new Error('Invalid EXPO_PUBLIC_SUPABASE_URL: expected a full URL such as https://project-ref.supabase.co');
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('Invalid EXPO_PUBLIC_SUPABASE_URL: only HTTP(S) URLs are supported.');
  }

  return createClient(parsedUrl.toString().replace(/\/$/, ''), supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: supabaseStorageKey,
      storage: supabaseStorage,
    },
  });
}

let nativeStorageFailureLogged = false;
export type SupabaseNativeStorageStatus = 'browser' | 'native' | 'native-unavailable';
export let supabaseNativeStorageStatus: SupabaseNativeStorageStatus = 'native';

function logNativeStorageFailure(operation: 'get' | 'set' | 'remove', caught: unknown): void {
  if (!__DEV__ || nativeStorageFailureLogged) return;
  nativeStorageFailureLogged = true;
  console.error('[DIAG][auth-storage] AsyncStorage operation failed', {
    at: new Date().toISOString(),
    operation,
    reason: caught instanceof Error ? caught.message : 'unknown',
  });
}

const supabaseProjectRef = parsedSupabaseUrl(supabaseUrl).hostname.split('.')[0];
export const supabaseStorageKey = `sb-${supabaseProjectRef}-auth-token`;

function parsedSupabaseUrl(url: string): URL {
  return new URL(url);
}

const supabaseStorage = {
  async getItem(key: string): Promise<string | null> {
    const browserStorage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    if (browserStorage) {
      supabaseNativeStorageStatus = 'browser';
      return browserStorage.getItem(key);
    }
    try {
      const value = await AsyncStorage.getItem(key);
      supabaseNativeStorageStatus = 'native';
      if (__DEV__) console.log('[DIAG][auth-storage] native session read', { at: new Date().toISOString(), found: value !== null });
      return value;
    } catch (caught) {
      supabaseNativeStorageStatus = 'native-unavailable';
      logNativeStorageFailure('get', caught);
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    const browserStorage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    if (browserStorage) {
      supabaseNativeStorageStatus = 'browser';
      browserStorage.setItem(key, value);
      return;
    }
    try {
      await AsyncStorage.setItem(key, value);
      supabaseNativeStorageStatus = 'native';
      if (__DEV__) console.log('[DIAG][auth-storage] native session persisted', { at: new Date().toISOString() });
    } catch (caught) {
      supabaseNativeStorageStatus = 'native-unavailable';
      logNativeStorageFailure('set', caught);
      throw caught;
    }
  },
  async removeItem(key: string): Promise<void> {
    const browserStorage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    if (browserStorage) {
      supabaseNativeStorageStatus = 'browser';
      browserStorage.removeItem(key);
      return;
    }
    try {
      await AsyncStorage.removeItem(key);
      supabaseNativeStorageStatus = 'native';
      if (__DEV__) console.log('[DIAG][auth-storage] native session removed', { at: new Date().toISOString() });
    } catch (caught) {
      supabaseNativeStorageStatus = 'native-unavailable';
      logNativeStorageFailure('remove', caught);
      throw caught;
    }
  },
};

export const supabase: SupabaseClient | null = configurationError ? null : createSupabaseClient();

export async function checkSupabaseConnection(): Promise<SupabaseConnectionResult> {
  const error = getSupabaseConfigurationError();
  if (error) return { success: false, message: error };

  try {
    const response = await fetch(`${supabaseUrl!.replace(/\/$/, '')}/auth/v1/settings`, {
      headers: {
        apikey: supabaseKey!,
      },
    });

    if (!response.ok) {
      return {
        success: false,
        status: response.status,
        message: `Supabase responded unsuccessfully (HTTP ${response.status}). Verify the project URL and public key.`,
      };
    }

    return {
      success: true,
      status: response.status,
      message: 'Connected successfully to the Supabase project.',
    };
  } catch {
    return {
      success: false,
      message: 'Network request failed. Check connectivity and EXPO_PUBLIC_SUPABASE_URL.',
    };
  }
}

export async function clearSupabaseSession(scope: 'global' | 'local' | 'others' = 'local'): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut({ scope });
    } catch (caught) {
      if (__DEV__) console.error('[DIAG][auth-storage] server sign-out failed; clearing local session', {
        scope,
        reason: caught instanceof Error ? caught.message : String(caught),
      });
    }
  }

  try {
    await supabaseStorage.removeItem(supabaseStorageKey);
  } catch (caught) {
    if (__DEV__) console.error('[DIAG][auth-storage] local session removal failed', {
      reason: caught instanceof Error ? caught.message : String(caught),
    });
  }
}
