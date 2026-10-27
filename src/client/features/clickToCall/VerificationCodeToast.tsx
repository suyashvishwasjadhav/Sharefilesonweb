import React, { useState } from 'react';
import { KeyRound, Copy, Check, X, ShieldCheck } from 'lucide-react';
import type { VerificationCodePayload } from '../../../shared/socketTypes.js';

interface VerificationCodeToastProps {
  incomingCode: VerificationCodePayload | null;
  onDismiss: () => void;
}

export const VerificationCodeToast: React.FC<VerificationCodeToastProps> = ({
  incomingCode,
  onDismiss,
}) => {
  const [copied, setCopied] = useState<boolean>(false);

  if (!incomingCode) return null;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(incomingCode.code);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }
    } catch (err) {
      console.warn('Failed to copy verification code:', err);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full bg-slate-900 text-white rounded-2xl p-5 shadow-2xl border border-slate-700/80 animate-in slide-in-from-bottom-5 fade-in">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400 shadow-inner">
            <KeyRound className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>Verification Code Beamed</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            </h4>
            <p className="text-[11px] text-slate-400">From {incomingCode.senderName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3.5 p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between">
        <span className="text-2xl font-black font-mono tracking-widest text-emerald-400 select-all">
          {incomingCode.code}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-300" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <p className="text-[10px] text-slate-400 mt-2 text-right">
        Auto-dismisses in 45 seconds
      </p>
    </div>
  );
};
