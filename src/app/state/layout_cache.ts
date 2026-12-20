import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type CacheEntry<T> = {
  data: T;
  cachedAt: number;
  invalidated?: boolean;
};

const PREFIX = 'medsupply.layout-cache.';
const memory = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const activeLayoutCallbacks = new Map<string, Set<() => void>>();

function storageKey(key: string) {
  return `${PREFIX}${encodeURIComponent(key)}`;
}

export function layoutCacheKey(scope: string, key: string) {
  return `${scope}:${key}`;
}

export async function clearAccountLayoutCache(scope: string) {
  const prefix = `${scope}:`;
  for (const key of Array.from(memory.keys())) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
  inflight.clear();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const matches = keys.filter((key) => key.startsWith(storageKey(prefix)));
    if (matches.length > 0) await AsyncStorage.multiRemove(matches);
  } catch {
    // Account cache isolation remains enforced by scope even if storage cleanup fails.
  }
}

export function invalidateLayoutCachePrefix(prefix: string, scope?: string) {
  const scopedPrefix = scope ? `${scope}:${prefix}` : prefix;
  for (const [key, entry] of memory.entries()) {
    if (key.startsWith(scopedPrefix)) memory.set(key, { ...entry, invalidated: true });
  }
  void AsyncStorage.getAllKeys().then(async (keys) => {
    const matches = keys.filter((key) => key.startsWith(storageKey(scopedPrefix)));
    await Promise.all(matches.map(async (key) => {
      try {
        const raw = await AsyncStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw) as CacheEntry<unknown>;
        await AsyncStorage.setItem(key, JSON.stringify({ ...parsed, invalidated: true }));
      } catch {
        // Preserve the cache entry if invalidation metadata cannot be persisted.
      }
    }));
  }).catch(() => undefined);
}

export function invalidateLayoutCache(key: string) {
  const current = memory.get(key);
  if (current) memory.set(key, { ...current, invalidated: true });
  void AsyncStorage.getItem(storageKey(key)).then((raw) => {
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as CacheEntry<unknown>;
      return AsyncStorage.setItem(storageKey(key), JSON.stringify({ ...parsed, invalidated: true }));
    } catch {
      return undefined;
    }
  }).catch(() => undefined);
}

export function clearLayoutCache(key: string) {
  memory.delete(key);
  inflight.delete(key);
  void AsyncStorage.removeItem(storageKey(key)).catch(() => undefined);
}

export async function readLayoutCache<T>(key: string): Promise<CacheEntry<T> | null> {
  const cached = memory.get(key);
  if (cached) return cached as CacheEntry<T>;
  try {
    const raw = await AsyncStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    memory.set(key, parsed as CacheEntry<unknown>);
    return parsed;
  } catch {
    return null;
  }
}

export async function writeLayoutCache<T>(key: string, data: T) {
  const entry: CacheEntry<T> = { data, cachedAt: Date.now(), invalidated: false };
  memory.set(key, entry as CacheEntry<unknown>);
  await AsyncStorage.setItem(storageKey(key), JSON.stringify(entry)).catch(() => undefined);
}

export function useLazyLayoutCache<T>(
  key: string,
  loader: () => Promise<T>,
  options?: { ttlMs?: number; enabled?: boolean; scope?: string; layoutId?: string },
) {
  const ttlMs = options?.ttlMs ?? 5 * 60 * 1000;
  const scopedKey = options?.scope ? layoutCacheKey(options.scope, key) : key;
  const enabled = options?.enabled ?? true;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const mounted = useRef(true);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const refresh = useCallback(async (force = true) => {
    if (!enabled) return;
    let request = inflight.get(scopedKey) as Promise<T> | undefined;
    if (!request) {
      setLoading(true);
      setError(false);
      request = loaderRef.current().then(async (next) => {
        await writeLayoutCache(scopedKey, next);
        if (mounted.current) setData(next);
        return next;
      }).finally(() => {
        inflight.delete(scopedKey);
      });
      inflight.set(scopedKey, request);
    }
    try {
      await request;
    } catch {
      if (mounted.current) setError(true);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [enabled, scopedKey]);

  useEffect(() => {
    mounted.current = true;
    const callbackKey = options?.scope && options.layoutId ? `${options.scope}:${options.layoutId}` : null;
    const revalidate = () => {
      void readLayoutCache<T>(scopedKey).then((entry) => {
        if (entry && (entry.invalidated === true || Date.now() - entry.cachedAt >= ttlMs)) void refresh(true);
        else if (!entry) void refresh(true);
      });
    };
    if (callbackKey) {
      const callbacks = activeLayoutCallbacks.get(callbackKey) ?? new Set<() => void>();
      callbacks.add(revalidate);
      activeLayoutCallbacks.set(callbackKey, callbacks);
    }

    let cancelled = false;
    if (!enabled) return () => { mounted.current = false; cancelled = true; };

    void readLayoutCache<T>(scopedKey).then((entry) => {
      if (cancelled) return;
      if (entry) {
        setData(entry.data);
        setLoading(false);
        const stale = entry.invalidated === true || Date.now() - entry.cachedAt >= ttlMs;
        if (stale) void refresh(true);
        // Invalidated entries refresh when their layout is opened; cached data remains visible immediately.
      } else {
        setLoading(true);
        void refresh(true);
      }
    });

    return () => {
      cancelled = true;
      mounted.current = false;
      if (callbackKey) {
        const callbacks = activeLayoutCallbacks.get(callbackKey);
        callbacks?.delete(revalidate);
        if (callbacks?.size === 0) activeLayoutCallbacks.delete(callbackKey);
      }
    };
  }, [enabled, scopedKey, ttlMs, refresh]);

  const forceRefresh = useCallback(() => {
    void refresh(true);
  }, [refresh]);

  return { data, loading, error, refresh: forceRefresh };
}

export function revalidateActiveLayout(layoutId: string, scope: string) {
  for (const callback of activeLayoutCallbacks.get(`${scope}:${layoutId}`) ?? []) callback();
}

export function clearLayoutCachePrefix(prefix: string, scope?: string) {
  const scopedPrefix = scope ? `${scope}:${prefix}` : prefix;
  for (const key of Array.from(memory.keys())) {
    if (key.startsWith(scopedPrefix)) memory.delete(key);
  }
  for (const key of Array.from(inflight.keys())) {
    if (key.startsWith(scopedPrefix)) inflight.delete(key);
  }
  void AsyncStorage.getAllKeys().then(async (keys) => {
    const matches = keys.filter((key) => key.startsWith(storageKey(scopedPrefix)));
    if (matches.length > 0) await AsyncStorage.multiRemove(matches);
  }).catch(() => undefined);
}
