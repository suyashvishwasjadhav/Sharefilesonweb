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
  // Mac Remote Suite
  isMacLockedFeedback: boolean;
  isPeekOpen: boolean;
  peekImageSrc: string | null;
  isPeekLoading: boolean;
  peekLastUpdated: number | null;
  isTrackpadOpen: boolean;
  dismissAlarm: () => void;
  toggleTorch: (enabled?: boolean) => Promise<void>;
  dismissClipboardToast: () => void;
  copyIncomingClipboard: () => Promise<boolean>;
  lockMac: () => Promise<boolean>;
  openPeekScreen: () => void;
  closePeekScreen: () => void;
  requestPeekScreen: () => void;
  openTrackpad: () => void;
  closeTrackpad: () => void;
  promptAccessibility: () => void;
}

export function usePhoneControl(sessionId?: string): PhoneControlState {
  const [isAlarmActive, setIsAlarmActive] = useState<boolean>(false);
  const [alarmTriggeredBy, setAlarmTriggeredBy] = useState<string>('MacBook Host');
  const [isTorchActive, setIsTorchActive] = useState<boolean>(false);
  const [isScreenFlashlight, setIsScreenFlashlight] = useState<boolean>(false);
  const [incomingClipboardText, setIncomingClipboardText] = useState<string | null>(null);
  const [incomingClipboardSender, setIncomingClipboardSender] = useState<string | null>(null);

  // Mac Remote Suite states
  const [isMacLockedFeedback, setIsMacLockedFeedback] = useState<boolean>(false);
  const [isPeekOpen, setIsPeekOpen] = useState<boolean>(false);
  const [peekImageSrc, setPeekImageSrc] = useState<string | null>(null);
  const [isPeekLoading, setIsPeekLoading] = useState<boolean>(false);
  const [peekLastUpdated, setPeekLastUpdated] = useState<number | null>(null);
  const [isTrackpadOpen, setIsTrackpadOpen] = useState<boolean>(false);

  const clipboardTimerRef = useRef<number | null>(null);
  const peekTimeoutRef = useRef<number | null>(null);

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

  const lockMac = useCallback(async (): Promise<boolean> => {
    if (!sessionId) return false;
    const socket = getSocket();
    if (!socket.connected) return false;

    return new Promise<boolean>((resolve) => {
      socket.emit('mac:lock', { sessionId }, (res) => {
        if (res?.success) {
          setIsMacLockedFeedback(true);
          setTimeout(() => setIsMacLockedFeedback(false), 2500);
          resolve(true);
        } else {
          resolve(false);
        }
      });
    });
  }, [sessionId]);

  const requestPeekScreen = useCallback(() => {
    if (!sessionId) return;
    const socket = getSocket();
    if (!socket.connected) return;

    setIsPeekLoading(true);

    if (peekTimeoutRef.current !== null) {
      clearTimeout(peekTimeoutRef.current);
    }
    peekTimeoutRef.current = window.setTimeout(() => {
      setIsPeekLoading(false);
      peekTimeoutRef.current = null;
    }, 12000);

    socket.emit('screen:peek_request', { sessionId }, (res) => {
      if (res?.success && res.imageBase64) {
        setPeekImageSrc(res.imageBase64);
        setPeekLastUpdated(res.timestamp || Date.now());
        setIsPeekLoading(false);
        if (peekTimeoutRef.current !== null) {
          clearTimeout(peekTimeoutRef.current);
          peekTimeoutRef.current = null;
        }
      }
    });
  }, [sessionId]);

  const openPeekScreen = useCallback(() => {
    setIsPeekOpen(true);
    requestPeekScreen();
  }, [requestPeekScreen]);

  const closePeekScreen = useCallback(() => {
    setIsPeekOpen(false);
  }, []);

  const openTrackpad = useCallback(() => {
    setIsTrackpadOpen(true);
  }, []);

  const closeTrackpad = useCallback(() => {
    setIsTrackpadOpen(false);
  }, []);

  const promptAccessibility = useCallback(() => {
    if (!sessionId) return;
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:prompt_ax', { sessionId });
    }
  }, [sessionId]);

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

    const onPeekReceived = (payload: { imageBase64: string; timestamp: number }) => {
      setPeekImageSrc(payload.imageBase64);
      setPeekLastUpdated(payload.timestamp);
      setIsPeekLoading(false);
      if (peekTimeoutRef.current !== null) {
        clearTimeout(peekTimeoutRef.current);
        peekTimeoutRef.current = null;
      }
    };

    const onMacLocked = () => {
      setIsMacLockedFeedback(true);
      setTimeout(() => setIsMacLockedFeedback(false), 2500);
    };

    socket.on('phone:find_buzzed', onFindBuzzed);
    socket.on('phone:find_dismissed', onFindDismissed);
    socket.on('phone:torch_set', onTorchSet);
    socket.on('clipboard:received', onClipboardReceived);
    socket.on('screen:peek_received', onPeekReceived);
    socket.on('mac:locked', onMacLocked);

    return () => {
      socket.off('phone:find_buzzed', onFindBuzzed);
      socket.off('phone:find_dismissed', onFindDismissed);
      socket.off('phone:torch_set', onTorchSet);
      socket.off('clipboard:received', onClipboardReceived);
      socket.off('screen:peek_received', onPeekReceived);
      socket.off('mac:locked', onMacLocked);
      buzzerService.stop();
      if (clipboardTimerRef.current !== null) {
        clearTimeout(clipboardTimerRef.current);
      }
      if (peekTimeoutRef.current !== null) {
        clearTimeout(peekTimeoutRef.current);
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
    isMacLockedFeedback,
    isPeekOpen,
    peekImageSrc,
    isPeekLoading,
    peekLastUpdated,
    isTrackpadOpen,
    dismissAlarm,
    toggleTorch,
    dismissClipboardToast,
    copyIncomingClipboard,
    lockMac,
    openPeekScreen,
    closePeekScreen,
    requestPeekScreen,
    openTrackpad,
    closeTrackpad,
    promptAccessibility,
  };
}

