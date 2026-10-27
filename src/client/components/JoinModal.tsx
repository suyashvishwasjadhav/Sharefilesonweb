import React, { useState, useRef, useEffect } from 'react';
import {
  Keyboard,
  ArrowRight,
  AlertCircle,
  Loader2,
  X,
  ShieldCheck,
} from 'lucide-react';
import { apiClient } from '../services/apiClient.js';
import { normalizeRoomCode, isValidRoomCodeFormat } from '../../shared/roomCode.js';
import type { VerifySessionResponse } from '../../shared/apiTypes.js';

interface JoinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (sessionInfo: VerifySessionResponse & { token: string }) => void;
  qrJoinUrl?: string;
  initialTab?: 'code' | 'qr';
}

export const JoinModal: React.FC<JoinModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 50);
    } else {
      setDigits(['', '', '', '', '', '']);
      setErrorMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDigitChange = (index: number, value: string) => {
    setErrorMessage(null);

    // Handle multi-character paste or typed string
    if (value.length > 1) {
      handlePastedCode(value);
      return;
    }

    const char = value.toUpperCase();
    const newDigits = [...digits];
    newDigits[index] = char;
    setDigits(newDigits);

    // Auto-advance to next input if filled
    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        // Move back and clear previous
        const newDigits = [...digits];
        newDigits[index - 1] = '';
        setDigits(newDigits);
        inputRefs.current[index - 1]?.focus();
      } else {
        const newDigits = [...digits];
        newDigits[index] = '';
        setDigits(newDigits);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === 'Enter') {
      handleSubmit();
    }
  };

  const handlePastedCode = (rawText: string) => {
    const cleaned = normalizeRoomCode(rawText).slice(0, 6);
    if (!cleaned) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < cleaned.length; i++) {
      newDigits[i] = cleaned[i]!;
    }
    setDigits(newDigits);

    // Focus last filled or 6th input
    const focusIndex = Math.min(cleaned.length, 5);
    inputRefs.current[focusIndex]?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData('text');
    handlePastedCode(pastedText);
  };

  const fullCode = digits.join('');

  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
  };

  const handleSubmit = async () => {
    if (fullCode.length !== 6) {
      setErrorMessage('Please enter all 6 characters of the room code.');
      triggerShake();
      return;
    }

    if (!isValidRoomCodeFormat(fullCode)) {
      setErrorMessage('Code contains invalid characters (0, O, 1, I, L are not used).');
      triggerShake();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await apiClient.verifyRoomCode(fullCode);
      onSuccess(result);
      onClose();
    } catch (err: unknown) {
      triggerShake();
      const message = err instanceof Error ? err.message : 'Invalid or expired room code';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in">
      <div
        className={`bg-white rounded-2xl border border-slate-200/90 shadow-xl max-w-md w-full overflow-hidden transition-transform ${
          isShaking ? 'animate-shake' : ''
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Connect to Room</h2>
              <p className="text-[11px] text-slate-500">Enter 6-character code to join local Wi-Fi transfer</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5">
          <div className="space-y-4">
            <p className="text-xs text-slate-600 text-center">
              Enter the 6-character code shown on the host device:
            </p>

            {/* 6 Segmented Character Boxes (3 - 3) */}
            <div className="flex items-center justify-center gap-1.5 sm:gap-2" onPaste={handlePaste}>
              {[0, 1, 2].map((idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  maxLength={1}
                  value={digits[idx]}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className="w-10 h-12 sm:w-11 sm:h-13 text-center text-lg sm:text-xl font-mono font-bold text-slate-900 uppercase bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden transition-all shadow-2xs"
                />
              ))}

              <span className="text-slate-300 font-bold text-lg select-none px-0.5">-</span>

              {[3, 4, 5].map((idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    inputRefs.current[idx] = el;
                  }}
                  type="text"
                  maxLength={1}
                  value={digits[idx]}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className="w-10 h-12 sm:w-11 sm:h-13 text-center text-lg sm:text-xl font-mono font-bold text-slate-900 uppercase bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden transition-all shadow-2xs"
                />
              ))}
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="flex items-center gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200/80 p-2.5 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span className="leading-tight">{errorMessage}</span>
              </div>
            )}

            {/* Action Button */}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || fullCode.length !== 6}
              className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Code...</span>
                </>
              ) : (
                <>
                  <span>Join Session</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Local Wi-Fi only (no internet data used)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
