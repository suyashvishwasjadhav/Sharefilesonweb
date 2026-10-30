import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';
import { buzzerService } from './buzzerService.js';
import { torchService } from './torchService.js';

export interface PhoneControlState {
  isAlarmActive: boolean;
  alarmTriggeredBy: string;
  isTorchActive: boolean;
  isScreenFlashlight: boolean;
  incomingClipboardText: string | null;
  incomingClipboardSender: string | null;
  dismissAlarm: () => void;
  toggleTorch: (enabled?: boolean) => Promise<void>;
  dismissClipboardToast: () => void;
  copyIncomingClipboard: () => Promise<boolean>;
}

export function usePhoneControl(sessionId?: string): PhoneControlState {
  const [isAlarmActive, setIsAlarmActive] = useState<boolean>(false);
  const [alarmTriggeredBy, setAlarmTriggeredBy] = useState<string>('MacBook Host');
  const [isTorchActive, setIsTorchActive] = useState<boolean>(false);
  const [isScreenFlashlight, setIsScreenFlashlight] = useState<boolean>(false);
  const [incomingClipboardText, setIncomingClipboardText] = useState<string | null>(null);
  const [incomingClipboardSender, setIncomingClipboardSender] = useState<string | null>(null);

  const clipboardTimerRef = useRef<number | null>(null);

  const dismissAlarm = useCallback(() => {
    buzzerService.stop();
    setIsAlarmActive(false);

    if (sessionId) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('phone:find_dismiss', {
          sessionId,
          targetDeviceId: socket.id,
        });
      }
    }
  }, [sessionId]);

  const toggleTorch = useCallback(async (enabled?: boolean) => {
    const nextState = enabled !== undefined ? enabled : !isTorchActive;
    const res = await torchService.setTorch(nextState);
    setIsTorchActive(nextState);
    setIsScreenFlashlight(nextState && !res.isHardware);

    if (sessionId) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('phone:torch_status', {
          sessionId,
          enabled: nextState,
          supported: res.isHardware,
        });
      }
    }
  }, [isTorchActive, sessionId]);

  const dismissClipboardToast = useCallback(() => {
    setIncomingClipboardText(null);
    setIncomingClipboardSender(null);
    if (clipboardTimerRef.current !== null) {
      clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }
  }, []);

  const copyIncomingClipboard = useCallback(async (): Promise<boolean> => {
    if (!incomingClipboardText) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(incomingClipboardText);
        dismissClipboardToast();
        return true;
      }
    } catch {}
    return false;
  }, [incomingClipboardText, dismissClipboardToast]);

  useEffect(() => {
    const socket = getSocket();

    const onFindBuzzed = (payload: { targetDeviceId?: string; active: boolean; triggeredByName: string }) => {
      // Check if addressed to us or broadcast
      if (!payload.targetDeviceId || payload.targetDeviceId === socket.id) {
        if (payload.active) {
          setAlarmTriggeredBy(payload.triggeredByName || 'MacBook Host');
          setIsAlarmActive(true);
          buzzerService.start();
        } else {
          setIsAlarmActive(false);
          buzzerService.stop();
        }
      }
    };

    const onFindDismissed = (payload: { targetDeviceId?: string }) => {
      if (!payload.targetDeviceId || payload.targetDeviceId === socket.id) {
        setIsAlarmActive(false);
        buzzerService.stop();
      }
    };

    const onTorchSet = async (payload: { targetDeviceId?: string; enabled: boolean }) => {
      if (!payload.targetDeviceId || payload.targetDeviceId === socket.id) {
        await toggleTorch(payload.enabled);
      }
    };

    const onClipboardReceived = (payload: { text: string; senderName: string }) => {
      setIncomingClipboardText(payload.text);
      setIncomingClipboardSender(payload.senderName);

      // Attempt automatic write if page is focused
      if (document.hasFocus?.() && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(payload.text).catch(() => {});
      }

      // Auto dismiss after 10 seconds
      if (clipboardTimerRef.current !== null) {
        clearTimeout(clipboardTimerRef.current);
      }
      clipboardTimerRef.current = window.setTimeout(() => {
        setIncomingClipboardText(null);
        setIncomingClipboardSender(null);
      }, 10000);
    };

    socket.on('phone:find_buzzed', onFindBuzzed);
    socket.on('phone:find_dismissed', onFindDismissed);
    socket.on('phone:torch_set', onTorchSet);
    socket.on('clipboard:received', onClipboardReceived);

    return () => {
      socket.off('phone:find_buzzed', onFindBuzzed);
      socket.off('phone:find_dismissed', onFindDismissed);
      socket.off('phone:torch_set', onTorchSet);
      socket.off('clipboard:received', onClipboardReceived);
      buzzerService.stop();
      if (clipboardTimerRef.current !== null) {
        clearTimeout(clipboardTimerRef.current);
      }
    };
  }, [sessionId, toggleTorch]);

  return {
    isAlarmActive,
    alarmTriggeredBy,
    isTorchActive,
    isScreenFlashlight,
    incomingClipboardText,
    incomingClipboardSender,
    dismissAlarm,
    toggleTorch,
    dismissClipboardToast,
    copyIncomingClipboard,
  };
}

