import React from 'react';
import { Radio, Video, X, Check } from 'lucide-react';
import type { StreamCallRequest } from '../../../shared/socketTypes.js';

interface IncomingStreamModalProps {
  request: StreamCallRequest | null;
  onAccept: () => void;
  onDecline: () => void;
}

export const IncomingStreamModal: React.FC<IncomingStreamModalProps> = ({
  request,
  onAccept,
  onDecline,
}) => {
  if (!request) return null;

  const isWalkieTalkie = request.mode === 'walkie_talkie';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 max-w-sm w-full p-6 text-center animate-in zoom-in-95 duration-200">
        {/* Animated Icon Ring */}
        <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 mb-4 ring-8 ring-emerald-50 animate-pulse">
          {isWalkieTalkie ? (
            <Radio className="w-8 h-8" />
          ) : (
            <Video className="w-8 h-8" />
          )}
        </div>

        <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 mb-2">
          {isWalkieTalkie ? 'Walkie-Talkie Call' : 'Video Monitor Stream'}
        </span>

        <h3 className="text-lg font-bold text-slate-900">
          Incoming from {request.callerName}
        </h3>
        <p className="text-xs text-slate-500 mt-1 mb-6">
          {isWalkieTalkie
            ? 'Real-time push-to-talk audio intercom over local Wi-Fi.'
            : 'Live camera video stream monitor over local Wi-Fi.'}
        </p>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onDecline}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-xs text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Decline</span>
          </button>

          <button
            type="button"
            onClick={onAccept}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-xs text-white bg-emerald-600 hover:bg-emerald-700 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
};
