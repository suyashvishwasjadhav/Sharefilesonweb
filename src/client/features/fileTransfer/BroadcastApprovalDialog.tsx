import React, { useEffect, useState } from 'react';
import {
  Shield,
  Check,
  X,
  FileText,
  Clock,
  Users,
} from 'lucide-react';
import { formatBytes } from '../../utils/formatBytes.js';
import type { BroadcastPermissionRequest } from '../../../shared/socketTypes.js';

interface BroadcastApprovalDialogProps {
  request: BroadcastPermissionRequest | null;
  onAllow: (requestId: string) => void;
  onDecline: (requestId: string, reason?: string) => void;
}

export const BroadcastApprovalDialog: React.FC<BroadcastApprovalDialogProps> = ({
  request,
  onAllow,
  onDecline,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState(30);

  useEffect(() => {
    if (!request) return;

    // Reset to 30 seconds
    setSecondsRemaining(30);

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [request]);

  if (!request) return null;

  const progressPercent = Math.max(0, Math.min(100, (secondsRemaining / 30) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="broadcast-request-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fade-in"
    >
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200/90 overflow-hidden transform animate-scale-up">
        {/* Top Header */}
        <div className="p-5 pb-4 border-b border-slate-100 flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0 shadow-2xs">
            <Shield className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 id="broadcast-request-title" className="text-sm font-semibold text-slate-900">
                Broadcast Request
              </h3>
              <span className="text-[10px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                Admin Mode
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              A guest device is requesting permission to broadcast a file to everyone in the room.
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4">
          {/* File & Device Summary Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 shadow-2xs">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {request.fileName}
                </p>
                <p className="text-[11px] text-slate-500 font-medium">
                  {formatBytes(request.fileSize)}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                From: <strong className="text-slate-800">{request.deviceName}</strong>
              </span>

              <span className="flex items-center gap-1 text-slate-500">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>Broadcasting to {request.peerCount} {request.peerCount === 1 ? 'peer' : 'peers'}</span>
              </span>
            </div>
          </div>

          {/* Countdown Timer with Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>Auto-declines in</span>
              </span>
              <span className="font-mono font-medium text-slate-700">
                {secondsRemaining}s
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 rounded-full ${
                  secondsRemaining > 10 ? 'bg-indigo-600' : 'bg-rose-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onDecline(request.requestId, 'Declined by host')}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-100 font-semibold text-xs transition-colors flex items-center justify-center gap-2"
          >
            <X className="w-4 h-4 text-slate-500" />
            <span>Decline</span>
          </button>

          <button
            type="button"
            onClick={() => onAllow(request.requestId)}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-xs shadow-xs transition-colors flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Allow Broadcast</span>
          </button>
        </div>
      </div>
    </div>
  );
};
