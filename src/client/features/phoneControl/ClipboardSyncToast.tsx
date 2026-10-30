import React, { useState } from 'react';
import { ClipboardCopy, Check, X } from 'lucide-react';

interface ClipboardSyncToastProps {
  text: string | null;
  senderName: string | null;
  onDismiss: () => void;
  onCopy: () => Promise<boolean>;
}

export const ClipboardSyncToast: React.FC<ClipboardSyncToastProps> = ({
  text,
  senderName,
  onDismiss,
  onCopy,
}) => {
  const [copied, setCopied] = useState(false);

  if (!text) return null;

  const handleCopyClick = async () => {
    const success = await onCopy();
    if (success) {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        onDismiss();
      }, 1500);
    }
  };

  return (
    <div className="fixed top-4 left-4 right-4 z-40 max-w-md mx-auto animate-in slide-in-from-top-4 duration-200">
      <div className="p-3.5 rounded-2xl bg-slate-900 text-white shadow-2xl border border-slate-700/80 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
          <ClipboardCopy className="w-5 h-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-slate-400 truncate">
            Copied from {senderName || 'Mac'}
          </p>
          <p className="text-xs font-semibold text-white truncate max-w-[200px]">
            {text}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyClick}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
              copied
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-900 hover:bg-slate-100'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copied</span>
              </>
            ) : (
              <span>Copy</span>
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

