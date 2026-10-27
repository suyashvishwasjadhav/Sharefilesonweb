import { useState, useEffect, useRef, useCallback } from 'react';
import { WakeLockManager } from '../utils/wakeLockManager.js';

export interface UseWakeLockResult {
  isWakeLockActive: boolean;
  hasSupport: boolean;
  requestWakeLock: () => Promise<boolean>;
  releaseWakeLock: () => Promise<void>;
}

export function useWakeLock(autoAcquire: boolean = false): UseWakeLockResult {
  const [isWakeLockActive, setIsWakeLockActive] = useState<boolean>(false);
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

  // Handle autoAcquire prop change
  useEffect(() => {
    if (autoAcquire) {
      manager.request();
    } else {
      manager.release();
    }
    return () => {
      if (autoAcquire) {
        manager.release();
      }
    };
  }, [autoAcquire, manager]);

  return {
    isWakeLockActive,
    hasSupport: manager.hasSupport,
    requestWakeLock,
    releaseWakeLock,
  };
}
