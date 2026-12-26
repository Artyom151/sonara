import type { PersistStorage, StorageValue } from 'zustand/middleware';

/**
 * localStorage writes are synchronous; the player store changes ~4×/s (time updates) and
 * serialises the whole queue each time, which stutters Android WebView. Coalesce writes:
 * at most one per `ms`, flushed immediately when the app is hidden or closed.
 */
export function throttledStorage<T>(ms = 3000): PersistStorage<T> {
  const pending = new Map<string, StorageValue<T>>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    for (const [k, v] of pending) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        /* quota / blocked */
      }
    }
    pending.clear();
  };

  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    window.addEventListener('pagehide', flush);
  }

  return {
    getItem: (k) => {
      const queued = pending.get(k);
      if (queued) return queued;
      const stored = localStorage.getItem(k);
      return stored === null ? null : JSON.parse(stored) as StorageValue<T>;
    },
    setItem: (k, v) => {
      pending.set(k, v);
      timer ??= setTimeout(flush, ms);
    },
    removeItem: (k) => {
      pending.delete(k);
      localStorage.removeItem(k);
    },
  };
}
