import React, { useState } from 'react';
import { PhoneCall, PhoneForwarded, Copy, Check, X, User } from 'lucide-react';
import type { CallNumberPayload } from '../../../shared/socketTypes.js';

interface ClickToCallModalProps {
  incomingNumber: CallNumberPayload | null;
  onDismiss: () => void;
}

export const ClickToCallModal: React.FC<ClickToCallModalProps> = ({
  incomingNumber,
  onDismiss,
}) => {
  const [copied, setCopied] = useState<boolean>(false);

  if (!incomingNumber) return null;

  const rawPhone = incomingNumber.phoneNumber.replace(/[\s()-]/g, '');

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(incomingNumber.phoneNumber);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch (err) {
      console.warn('Failed to copy phone number:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 relative overflow-hidden">
        {/* Subtle background glow */}
        <div className="absolute -top-12 -right-12 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

        {/* Header icon */}
        <div className="flex items-start justify-between">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shadow-inner">
            <PhoneCall className="w-6 h-6 animate-pulse" />
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="mt-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
            Click to Call • Beamed from {incomingNumber.senderName}
          </span>

          {incomingNumber.contactName && (
            <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <User className="w-3.5 h-3.5 text-slate-400" />
              <span>{incomingNumber.contactName}</span>
            </div>
          )}

          <div className="mt-2 text-2xl font-black tracking-tight text-slate-900 font-mono select-all">
            {incomingNumber.phoneNumber}
          </div>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Tap below to open your phone's native dialer with this number pre-filled.
          </p>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-2.5">
          <a
            href={`tel:${rawPhone}`}
            onClick={onDismiss}
            className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-700/20 transition-all cursor-pointer text-center"
          >
            <PhoneForwarded className="w-4 h-4" />
            <span>Open Phone Dialer</span>
          </a>

          <button
            type="button"
            onClick={handleCopy}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700 font-bold">Copied to Clipboard!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-500" />
                <span>Copy Number</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
