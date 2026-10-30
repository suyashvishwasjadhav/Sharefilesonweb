import { useState, useEffect, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';

interface BatteryManager extends EventTarget {
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  level: number;
  addEventListener(type: 'chargingchange' | 'levelchange', listener: () => void): void;
  removeEventListener(type: 'chargingchange' | 'levelchange', listener: () => void): void;
}

export interface BatteryState {
  level: number; // 0.0 to 1.0
  charging: boolean;
  isSupported: boolean;
}

export function useBatteryMonitor(sessionId?: string): BatteryState {
  const [batteryState, setBatteryState] = useState<BatteryState>({
    level: 1.0,
    charging: false,
    isSupported: false,
  });

  const lastSentRef = useRef<{ level: number; charging: boolean }>({ level: -1, charging: false });

  useEffect(() => {
    let batteryObj: BatteryManager | null = null;
    let isMounted = true;

    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { getBattery?: () => Promise<BatteryManager> }) : undefined;
    if (!nav?.getBattery) {
      return;
    }

    const reportBattery = (b: BatteryManager) => {
      if (!isMounted) return;
      const state: BatteryState = {
        level: b.level,
        charging: b.charging,
        isSupported: true,
      };
      setBatteryState(state);

      if (
        sessionId &&
        (Math.abs(lastSentRef.current.level - b.level) >= 0.01 || lastSentRef.current.charging !== b.charging)
      ) {
        lastSentRef.current = { level: b.level, charging: b.charging };
        const socket = getSocket();
        if (socket.connected) {
          socket.emit('device:battery_update', {
            sessionId,
            level: b.level,
            charging: b.charging,
          });
        }
      }
    };

    nav.getBattery().then((b) => {
      if (!isMounted) return;
      batteryObj = b;
      reportBattery(b);

      const onLevelChange = () => reportBattery(b);
      const onChargingChange = () => reportBattery(b);

      b.addEventListener('levelchange', onLevelChange);
      b.addEventListener('chargingchange', onChargingChange);
    }).catch(() => {
      // Battery API not permitted
    });

    return () => {
      isMounted = false;
      if (batteryObj) {
        // Event listeners are garbage collected with the instance
      }
    };
  }, [sessionId]);

  return batteryState;
}

