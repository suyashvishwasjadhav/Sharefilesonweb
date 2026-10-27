import React from 'react';
import {
  Download,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  Users,
  Smartphone,
  Tablet,
  Laptop,
  Monitor,
  Globe,
} from 'lucide-react';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatSpeed } from '../../utils/formatSpeed.js';
import type { DeviceTransferStatus, DeviceInfo } from '../../../shared/socketTypes.js';

interface TransferProgressGridProps {
  fileName: string;
  fileSize: number;
  devices: DeviceInfo[];
  deviceStatuses: Record<string, DeviceTransferStatus>;
  onRetryDevice?: (deviceId: string) => void;
}

export const TransferProgressGrid: React.FC<TransferProgressGridProps> = ({
  fileName,
  fileSize,
  devices,
  deviceStatuses,
  onRetryDevice,
}) => {
  const getDeviceIcon = (type?: DeviceInfo['deviceType'], name?: string) => {
    const lowerName = (name || '').toLowerCase();
    if (type === 'ios' || lowerName.includes('ipad')) {
      if (lowerName.includes('ipad')) {
        return <Tablet className="w-4 h-4 text-indigo-600" />;
      }
      return <Smartphone className="w-4 h-4 text-slate-700" />;
    }
    if (type === 'android' || lowerName.includes('phone') || lowerName.includes('android')) {
      return <Smartphone className="w-4 h-4 text-emerald-600" />;
    }
    if (type === 'mac' || lowerName.includes('mac')) {
      return <Laptop className="w-4 h-4 text-slate-800" />;
    }
    if (type === 'windows' || lowerName.includes('windows')) {
      return <Monitor className="w-4 h-4 text-sky-600" />;
    }
    return <Globe className="w-4 h-4 text-slate-500" />;
  };

  const completedCount = devices.filter(
    (d) => deviceStatuses[d.deviceId]?.status === 'completed',
  ).length;

  const totalDevices = devices.length;

  if (totalDevices === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
      {/* File & Overall Transfer Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="min-w-0 flex-1 pr-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-900 truncate">
              {fileName}
            </span>
            <span className="text-[11px] text-slate-400 shrink-0">
              ({formatBytes(fileSize)})
            </span>
          </div>
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              Broadcasting to {totalDevices} {totalDevices === 1 ? 'peer' : 'peers'}
            </span>
          </p>
        </div>

        {/* Aggregated Completion Badge */}
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-medium text-slate-700 shrink-0">
          <span>{completedCount} of {totalDevices} done</span>
        </div>
      </div>

      {/* Per-Device Live Progress List */}
      <div className="space-y-3">
        {devices.map((device) => {
          const statusObj = deviceStatuses[device.deviceId];
          const status = statusObj?.status || 'waiting';
          const progress = statusObj?.progress ?? 0;
          const speed = statusObj?.speedBytesPerSec ?? 0;

          return (
            <div
              key={device.deviceId}
              className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center shrink-0 shadow-2xs">
                    {getDeviceIcon(device.deviceType, device.deviceName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {device.deviceName}
                    </p>
                    <p className="text-[10px] text-slate-500 uppercase tracking-wider font-mono">
                      {device.deviceType || 'peer'}
                    </p>
                  </div>
                </div>

                {/* Status Tag */}
                <div className="flex items-center gap-2 shrink-0">
                  {status === 'waiting' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                      <Clock className="w-3 h-3 text-amber-600" />
                      <span>Waiting</span>
                    </span>
                  )}

                  {status === 'downloading' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-emerald-700 font-medium">
                        {formatSpeed(speed).mbsText}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                        <Download className="w-3 h-3 text-emerald-600 animate-bounce" />
                        <span>{progress}%</span>
                      </span>
                    </div>
                  )}

                  {status === 'completed' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>Received</span>
                    </span>
                  )}

                  {status === 'failed' && (
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-md">
                        <AlertCircle className="w-3 h-3 text-rose-500" />
                        <span>Failed</span>
                      </span>
                      {onRetryDevice && (
                        <button
                          type="button"
                          onClick={() => onRetryDevice(device.deviceId)}
                          className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition-colors"
                          title="Retry device"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    status === 'completed'
                      ? 'bg-emerald-500 w-full'
                      : status === 'failed'
                        ? 'bg-rose-500 w-full'
                        : 'bg-emerald-600'
                  }`}
                  style={{
                    width: status === 'completed' || status === 'failed' ? '100%' : `${progress}%`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
