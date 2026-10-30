import { useState, useEffect, useRef, useCallback } from 'react';
import { WakeLockManager } from '../utils/wakeLockManager.js';

export interface UseWakeLockResult {
  isWakeLockActive: boolean;
  hasSupport: boolean;
  isAlwaysAwake: boolean;
  toggleAlwaysAwake: () => Promise<boolean>;
  requestWakeLock: () => Promise<boolean>;
  releaseWakeLock: () => Promise<void>;
}

const ALWAYS_AWAKE_STORAGE_KEY = 'localsend_always_awake';

export function useWakeLock(autoAcquire: boolean = false): UseWakeLockResult {
  const [isWakeLockActive, setIsWakeLockActive] = useState<boolean>(false);
  const [isAlwaysAwake, setIsAlwaysAwake] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      return localStorage.getItem(ALWAYS_AWAKE_STORAGE_KEY) === 'true';
    }
    return false;
  });
  const managerRef = useRef<WakeLockManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new WakeLockManager((active) => {
      setIsWakeLockActive(active);
    });
  }

  const manager = managerRef.current;

  const requestWakeLock = useCallback(async (): Promise<boolean> => {
    return manager.request();
  }, [manager]);

  const releaseWakeLock = useCallback(async (): Promise<void> => {
    return manager.release();
  }, [manager]);

  const toggleAlwaysAwake = useCallback(async (): Promise<boolean> => {
    const nextVal = !isAlwaysAwake;
    setIsAlwaysAwake(nextVal);
    try {
      localStorage.setItem(ALWAYS_AWAKE_STORAGE_KEY, String(nextVal));
    } catch {}
    if (nextVal) {
      await manager.request();
    } else if (!autoAcquire) {
      await manager.release();
    }
    return nextVal;
  }, [isAlwaysAwake, autoAcquire, manager]);

  // Handle visibility change (tab switching)
  useEffect(() => {
    const onVisibilityChange = () => {
      manager.handleVisibilityChange();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };
    }
  }, [manager]);

  // Handle autoAcquire or isAlwaysAwake prop change
  useEffect(() => {
    const shouldBeActive = autoAcquire || isAlwaysAwake;
    if (shouldBeActive) {
      manager.request();
    } else {
      manager.release();
    }
    return () => {
      if (autoAcquire && !isAlwaysAwake) {
        manager.release();
      }
    };
  }, [autoAcquire, isAlwaysAwake, manager]);

  return {
    isWakeLockActive,
    hasSupport: manager.hasSupport,
    isAlwaysAwake,
    toggleAlwaysAwake,
    requestWakeLock,
    releaseWakeLock,
  };
}
