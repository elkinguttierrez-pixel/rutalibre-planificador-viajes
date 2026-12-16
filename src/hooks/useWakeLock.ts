import { useCallback, useEffect, useRef } from 'react';

/**
 * Keeps the device screen awake while GPS tracking is actively running.
 */
export function useWakeLock(isActive: boolean) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const release = useCallback(() => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    if (current) {
      void current.release().catch(() => {
        // Ignore release errors
      });
    }
  }, []);

  const request = useCallback(() => {
    if (!('wakeLock' in navigator) || !navigator.wakeLock || sentinelRef.current) return;
    void navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        if (!isActiveRef.current) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
      })
      .catch(() => {
        // Wake Lock may be unavailable on desktop or battery saver
      });
  }, []);

  useEffect(() => {
    if (isActive) {
      request();
    } else {
      release();
    }
  }, [isActive, request, release]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isActiveRef.current) {
        request();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      release();
    };
  }, [request, release]);
}
