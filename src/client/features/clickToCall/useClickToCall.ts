import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket } from '../../services/socketClient.js';
import type { CallNumberPayload, VerificationCodePayload } from '../../../shared/socketTypes.js';

interface UseClickToCallOptions {
  sessionId?: string;
  myDeviceName?: string;
}

export function useClickToCall({ sessionId }: UseClickToCallOptions = {}) {
  const [incomingNumber, setIncomingNumber] = useState<CallNumberPayload | null>(null);
  const [incomingCode, setIncomingCode] = useState<VerificationCodePayload | null>(null);
  const [isBeaming, setIsBeaming] = useState<boolean>(false);
  const [beamedSuccessMsg, setBeamedSuccessMsg] = useState<string | null>(null);
  const [recentNumbers, setRecentNumbers] = useState<CallNumberPayload[]>([]);

  const codeDismissTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const onIncomingNumber = (payload: CallNumberPayload) => {
      setIncomingNumber(payload);
      setRecentNumbers((prev) => [payload, ...prev.filter((p) => p.phoneNumber !== payload.phoneNumber)].slice(0, 5));

      // Haptic feedback on phone
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([100, 50, 100]);
      }
    };

    const onIncomingCode = (payload: VerificationCodePayload) => {
      setIncomingCode(payload);

      // Play soft chime sound
      try {
        const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioContextClass) {
          const ctx = new AudioContextClass();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.15);
          gain.gain.setValueAtTime(0.2, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.25);
        }
      } catch {
        // Ignore audio context errors
      }

      // Auto dismiss after 45s
      if (codeDismissTimerRef.current) {
        clearTimeout(codeDismissTimerRef.current);
      }
      codeDismissTimerRef.current = setTimeout(() => {
        setIncomingCode(null);
      }, 45000);
    };

    socket.on('call:incoming_number', onIncomingNumber);
    socket.on('call:incoming_code', onIncomingCode);

    return () => {
      socket.off('call:incoming_number', onIncomingNumber);
      socket.off('call:incoming_code', onIncomingCode);
      if (codeDismissTimerRef.current) {
        clearTimeout(codeDismissTimerRef.current);
      }
    };
  }, []);

  const beamNumber = useCallback(
    async (phoneNumber: string, contactName?: string): Promise<boolean> => {
      const trimmed = phoneNumber.trim();
      if (!trimmed || !sessionId) return false;

      setIsBeaming(true);
      const socket = getSocket();

      return new Promise<boolean>((resolve) => {
        socket.emit(
          'call:beam_number',
          {
            sessionId,
            phoneNumber: trimmed,
            contactName,
          },
          (res) => {
            setIsBeaming(false);
            if (res?.success) {
              setBeamedSuccessMsg(`Beamed ${trimmed} to phone dialer!`);
              setTimeout(() => setBeamedSuccessMsg(null), 4000);
              resolve(true);
            } else {
              resolve(false);
            }
          },
        );
      });
    },
    [sessionId],
  );

  const beamCode = useCallback(
    async (code: string): Promise<boolean> => {
      const trimmed = code.trim();
      if (!trimmed || !sessionId) return false;

      setIsBeaming(true);
      const socket = getSocket();

      return new Promise<boolean>((resolve) => {
        socket.emit(
          'call:beam_code',
          {
            sessionId,
            code: trimmed,
          },
          (res) => {
            setIsBeaming(false);
            if (res?.success) {
              setBeamedSuccessMsg(`Verification code beamed to computer!`);
              setTimeout(() => setBeamedSuccessMsg(null), 4000);
              resolve(true);
            } else {
              resolve(false);
            }
          },
        );
      });
    },
    [sessionId],
  );

  const dismissIncomingNumber = useCallback(() => {
    setIncomingNumber(null);
  }, []);

  const dismissIncomingCode = useCallback(() => {
    setIncomingCode(null);
    if (codeDismissTimerRef.current) {
      clearTimeout(codeDismissTimerRef.current);
    }
  }, []);

  return {
    incomingNumber,
    incomingCode,
    isBeaming,
    beamedSuccessMsg,
    recentNumbers,
    beamNumber,
    beamCode,
    dismissIncomingNumber,
    dismissIncomingCode,
  };
}
