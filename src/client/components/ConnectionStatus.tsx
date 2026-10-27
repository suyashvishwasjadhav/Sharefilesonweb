import React from 'react';
import { Wifi, Smartphone, AlertCircle, Clock } from 'lucide-react';
import type { SessionStateType } from '../../shared/constants.js';

interface ConnectionStatusProps {
  status: SessionStateType | 'connecting' | 'disconnected' | 'idle';
  deviceName?: string;
  deviceCount?: number;
  className?: string;
}

export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  status,
  deviceName,
  deviceCount,
  className = '',
}) => {
  switch (status) {
    case 'idle':
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200/60 ${className}`}
        >
          <span className="h-2 w-2 rounded-full bg-slate-400" />
          <span>Ready to Host</span>
        </div>
      );
    case 'paired':
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200/60 transition-all ${className}`}
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
          <span>
            {deviceCount && deviceCount > 1
              ? `${deviceCount} Devices Connected`
              : `Connected: ${deviceName || 'Phone'}`}
          </span>
        </div>
      );

    case 'waiting':
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-xs font-medium border border-amber-200/60 ${className}`}
        >
          <span className="relative flex h-2 w-2">
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500 animate-pulse"></span>
          </span>
          <Wifi className="w-3.5 h-3.5 text-amber-600" />
          <span>Waiting for phone to scan...</span>
        </div>
      );

    case 'connecting':
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200/60 ${className}`}
        >
          <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse"></span>
          <span>Connecting...</span>
        </div>
      );

    case 'expired':
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200 ${className}`}
        >
          <Clock className="w-3.5 h-3.5 text-slate-500" />
          <span>Session expired</span>
        </div>
      );

    case 'disconnected':
    case 'revoked':
    default:
      return (
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200/60 ${className}`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
          <span>Disconnected</span>
        </div>
      );
  }
};
