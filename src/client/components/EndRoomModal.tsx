import React from 'react';
import { Power, X, AlertTriangle, Users } from 'lucide-react';

interface EndRoomModalProps {
  isOpen: boolean;
  connectedCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export const EndRoomModal: React.FC<EndRoomModalProps> = ({
  isOpen,
  connectedCount,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-room-title"
    >
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200/80 max-w-md w-full overflow-hidden animate-scale-in">
        {/* Header with warning badge */}
        <div className="p-6 pb-4">
          <div className="flex items-center justify-between mb-4">
            <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/60 flex items-center justify-center">
              <Power className="w-5 h-5 text-rose-600" />
            </div>
            <button
              onClick={onCancel}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <h3 id="end-room-title" className="text-lg font-semibold text-slate-900 leading-snug">
            End Session for All Devices?
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            This will immediately disconnect all connected devices, abort any in-progress transfers, and purge staged files from this Mac.
          </p>

          {/* Active Devices Warning Note */}
          {connectedCount > 0 && (
            <div className="mt-4 flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-800 text-xs font-medium">
              <Users className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                {connectedCount} {connectedCount === 1 ? 'device is' : 'devices are'} currently connected and will be evicted.
              </span>
            </div>
          )}

          <div className="mt-3 flex items-start gap-2 text-xs text-slate-500">
            <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>This action cannot be undone. Guests will be notified with a clean exit screen.</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-2xs flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors shadow-xs flex items-center gap-1.5"
          >
            <Power className="w-3.5 h-3.5" />
            <span>End Room Now</span>
          </button>
        </div>
      </div>
    </div>
  );
};
