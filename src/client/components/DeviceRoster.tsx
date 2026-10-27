import React from 'react';
import {
  Smartphone,
  Tablet,
  Laptop,
  Monitor,
  Globe,
  Users,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { DeviceInfo } from '../../shared/socketTypes.js';

interface DeviceRosterProps {
  devices: DeviceInfo[];
  hostDeviceName?: string;
}

export const DeviceRoster: React.FC<DeviceRosterProps> = ({
  devices,
  hostDeviceName = 'MacBook (Host)',
}) => {
  const getDeviceIcon = (type?: DeviceInfo['deviceType'], name?: string) => {
    const lowerName = (name || '').toLowerCase();
    if (type === 'ios' || lowerName.includes('ipad')) {
      if (lowerName.includes('ipad')) {
        return <Tablet className="w-5 h-5 text-indigo-600" />;
      }
      return <Smartphone className="w-5 h-5 text-slate-700" />;
    }
    if (type === 'android' || lowerName.includes('phone') || lowerName.includes('android')) {
      return <Smartphone className="w-5 h-5 text-emerald-600" />;
    }
    if (type === 'mac' || lowerName.includes('mac')) {
      return <Laptop className="w-5 h-5 text-slate-800" />;
    }
    if (type === 'windows' || lowerName.includes('windows')) {
      return <Monitor className="w-5 h-5 text-sky-600" />;
    }
    if (type === 'linux' || lowerName.includes('linux')) {
      return <Monitor className="w-5 h-5 text-amber-600" />;
    }
    return <Globe className="w-5 h-5 text-slate-500" />;
  };

  const getDeviceTypeBadge = (type?: DeviceInfo['deviceType'], name?: string) => {
    const lowerName = (name || '').toLowerCase();
    if (type === 'ios' || lowerName.includes('iphone') || lowerName.includes('ipad')) {
      return { label: 'Apple iOS', bg: 'bg-slate-100 text-slate-700 border-slate-200' };
    }
    if (type === 'android' || lowerName.includes('phone') || lowerName.includes('android')) {
      return { label: 'Android', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' };
    }
    if (type === 'mac' || lowerName.includes('mac')) {
      return { label: 'macOS', bg: 'bg-slate-100 text-slate-800 border-slate-200' };
    }
    if (type === 'windows' || lowerName.includes('windows')) {
      return { label: 'Windows', bg: 'bg-sky-50 text-sky-700 border-sky-200/80' };
    }
    if (type === 'linux' || lowerName.includes('linux')) {
      return { label: 'Linux', bg: 'bg-amber-50 text-amber-700 border-amber-200/80' };
    }
    return { label: 'Web Browser', bg: 'bg-slate-100 text-slate-600 border-slate-200' };
  };

  const totalConnected = devices.length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Connected Peers</h2>
            <p className="text-[11px] text-slate-500">Live multi-device room roster</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>{totalConnected + 1} in Room</span>
        </div>
      </div>

      {/* Devices Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Host Card (Always First) */}
        <div className="p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 flex items-center gap-3 shadow-2xs">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0 shadow-2xs">
            <Laptop className="w-5 h-5 text-slate-800" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {hostDeviceName}
              </span>
              <span className="text-[10px] bg-slate-900 text-white font-semibold px-1.5 py-0.2 rounded shrink-0">
                Host
              </span>
            </div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>Primary Room Server</span>
            </p>
          </div>
        </div>

        {/* Connected Guest Devices */}
        {devices.map((device) => {
          const badge = getDeviceTypeBadge(device.deviceType, device.deviceName);
          return (
            <div
              key={device.deviceId}
              className="p-3.5 rounded-xl border border-emerald-200/80 bg-emerald-50/30 flex items-center gap-3 shadow-2xs transition-all animate-in fade-in"
            >
              <div className="w-10 h-10 rounded-xl bg-white border border-emerald-200/80 flex items-center justify-center shrink-0 shadow-2xs">
                {getDeviceIcon(device.deviceType, device.deviceName)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {device.deviceName}
                  </span>
                  <span
                    className={`text-[9px] font-semibold px-1.5 py-0.2 rounded-md border shrink-0 ${badge.bg}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-700/90 flex items-center gap-1 mt-0.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>Connected over Wi-Fi</span>
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Empty State when only Host is connected */}
      {totalConnected === 0 && (
        <div className="py-6 text-center space-y-2 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <div className="w-8 h-8 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <Wifi className="w-4 h-4 animate-pulse" />
          </div>
          <p className="text-xs font-medium text-slate-700">Waiting for devices to join</p>
          <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
            Scan the QR code or enter the 6-character room code on your phone or tablet to connect.
          </p>
        </div>
      )}

      {/* Footer Info */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
        <span className="flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Local subnet only</span>
        </span>
        <span>Zero cloud routing</span>
      </div>
    </div>
  );
};
