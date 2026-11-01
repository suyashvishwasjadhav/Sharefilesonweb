import React from 'react';
import { Eye, RotateCw, X, Monitor, ShieldCheck } from 'lucide-react';

interface PeekScreenModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  isLoading: boolean;
  lastUpdated: number | null;
  onRefresh: () => void;
  onClose: () => void;
}

export const PeekScreenModal: React.FC<PeekScreenModalProps> = ({
  isOpen,
  imageSrc,
  isLoading,
  lastUpdated,
  onRefresh,
  onClose,
}) => {
  if (!isOpen) return null;

  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString()
    : 'Just now';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-md animate-in fade-in duration-200 h-[100dvh] overflow-hidden">
      {/* Top Header */}
      <div className="p-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between border-b border-slate-800 text-white shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Eye className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <span>Sneak Peek (Mac Screen)</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </h3>
            <p className="text-[11px] text-slate-400">
              {isLoading ? 'Snapping Mac screen photo...' : `Updated at ${formattedTime}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Image Display Area */}
      <div className="flex-1 flex items-center justify-center p-4 overflow-hidden relative">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/70 backdrop-blur-xs text-white p-6 text-center space-y-3">
            <div className="w-9 h-9 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-white">Taking Mac Photo...</p>
              <p className="text-xs text-slate-300 max-w-xs">
                Capturing silent snapshot of your Mac screen.
              </p>
            </div>
          </div>
        )}

        {imageSrc ? (
          <div className="w-full h-full max-w-4xl flex items-center justify-center">
            <img
              src={imageSrc}
              alt="Mac Screen Snapshot"
              className="max-h-full max-w-full object-contain rounded-xl border border-slate-800 shadow-2xl"
            />
          </div>
        ) : !isLoading ? (
          <div className="text-center space-y-3 p-6 max-w-xs text-slate-400">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/80 text-slate-400 flex items-center justify-center mx-auto">
              <Monitor className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-slate-300">No snapshot yet</p>
            <p className="text-[11px] text-slate-500">
              Tap <span className="text-indigo-400 font-semibold">"Take Sneak Peek"</span> below to take a silent snapshot.
            </p>
          </div>
        ) : null}
      </div>

      {/* Bottom Action Bar */}
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Local Wi-Fi • Silent & Private</span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/30 active:scale-95 transition-all cursor-pointer"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Take Sneak Peek</span>
        </button>
      </div>
    </div>
  );
};

