import React from 'react';
import { BellRing, Volume2, CheckCircle2 } from 'lucide-react';

interface FindPhoneAlarmModalProps {
  isOpen: boolean;
  triggeredBy: string;
  onDismiss: () => void;
}

export const FindPhoneAlarmModal: React.FC<FindPhoneAlarmModalProps> = ({
  isOpen,
  triggeredBy,
  onDismiss,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-rose-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border-4 border-rose-500 text-center space-y-6 relative overflow-hidden">
        {/* Pulsing Emergency Glow Background */}
        <div className="absolute -top-12 -left-12 w-40 h-40 bg-rose-400/20 rounded-full blur-2xl animate-pulse" />
        <div className="absolute -bottom-12 -right-12 w-40 h-40 bg-amber-400/20 rounded-full blur-2xl animate-pulse" />

        {/* Siren Animation Icon */}
        <div className="relative mx-auto w-24 h-24 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-rose-500/20 animate-ping" />
          <div className="relative w-20 h-20 rounded-full bg-gradient-to-tr from-rose-600 to-amber-500 text-white flex items-center justify-center shadow-lg shadow-rose-500/40">
            <BellRing className="w-10 h-10 animate-bounce" />
          </div>
        </div>

        {/* Text */}
        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900 tracking-tight">
            PHONE LOCATOR ACTIVE
          </h2>
          <p className="text-sm font-medium text-slate-600">
            Pinging from <span className="font-semibold text-rose-600">{triggeredBy}</span>
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 text-xs font-semibold border border-rose-200">
            <Volume2 className="w-3.5 h-3.5 animate-pulse" />
            <span>Siren & Vibration Active</span>
          </div>
        </div>

        {/* Found It Dismiss Button */}
        <button
          type="button"
          onClick={onDismiss}
          className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-base shadow-lg shadow-emerald-600/30 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <CheckCircle2 className="w-5 h-5" />
          <span>I Found My Phone!</span>
        </button>
      </div>
    </div>
  );
};

