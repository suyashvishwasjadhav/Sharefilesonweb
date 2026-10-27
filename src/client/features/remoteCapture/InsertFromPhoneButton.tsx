import { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Video,
  Mic,
  ChevronDown,
  Loader2,
  X,
  FileText,
  AlertCircle,
  Clock,
} from 'lucide-react';
import type { DeviceInfo } from '../../../shared/socketTypes.js';

interface InsertFromPhoneButtonProps {
  connectedDevices: DeviceInfo[];
  isRequesting: boolean;
  targetDeviceName: string | null;
  declinedMessage: string | null;
  busyMessage?: string | null;
  onRequestCapture: (mode: 'photo' | 'video' | 'audio' | 'document', targetDeviceId?: string) => void;
  onCancelCapture: () => void;
  onDismissDeclined: () => void;
  onDismissBusy?: () => void;
}

export function InsertFromPhoneButton({
  connectedDevices,
  isRequesting,
  targetDeviceName,
  declinedMessage,
  busyMessage,
  onRequestCapture,
  onCancelCapture,
  onDismissDeclined,
  onDismissBusy,
}: InsertFromPhoneButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Close menu on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasPairedDevices = connectedDevices.length > 0;

  const handleSelectMode = (mode: 'photo' | 'video' | 'audio' | 'document') => {
    setIsOpen(false);
    onRequestCapture(mode, selectedDeviceId || undefined);
  };

  return (
    <div className="relative inline-block" ref={menuRef}>
      {/* Declined Alert Toast */}
      {declinedMessage && (
        <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-800 flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{declinedMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissDeclined}
            className="p-1 text-amber-600 hover:text-amber-800 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Concurrency Barrier: Device Busy Toast */}
      {busyMessage && (
        <div className="mb-3 p-3 rounded-xl bg-blue-50 border border-blue-200/90 text-xs text-blue-900 flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-600 shrink-0" />
            <div>
              <span className="font-semibold">Device Busy</span>: <span>{busyMessage}</span>
            </div>
          </div>
          {onDismissBusy && (
            <button
              type="button"
              onClick={onDismissBusy}
              className="p-1 text-blue-600 hover:text-blue-800 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Active Requesting State */}
      {isRequesting ? (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center animate-pulse">
              <Camera className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-emerald-950">
                  Waiting for {targetDeviceName || 'phone'}...
                </span>
                <Loader2 className="w-3 h-3 text-emerald-600 animate-spin" />
              </div>
              <p className="text-[11px] text-emerald-700">Snap a photo on your phone to beam here</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelCapture}
            className="px-2.5 py-1 rounded-lg text-xs font-medium text-emerald-800 hover:text-emerald-950 bg-emerald-100/80 hover:bg-emerald-200/80 transition-colors cursor-pointer flex items-center gap-1"
          >
            <X className="w-3 h-3" /> Cancel
          </button>
        </div>
      ) : (
        /* Normal State Button */
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-xs border bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-transparent hover:from-emerald-500 hover:to-teal-500 active:scale-98"
          >
            <Camera className="w-4 h-4" />
            <span>Insert from Phone (Photo / Doc)</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      )}

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200/80 py-2 z-30 animate-in fade-in zoom-in-95 duration-150">
          <div className="px-3 py-1.5 border-b border-slate-100 mb-1 flex items-center justify-between">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Continuity Capture
            </p>
            {hasPairedDevices && (
              <span className="text-[10px] font-bold text-emerald-600 px-1.5 py-0.5 rounded-full bg-emerald-50">
                {connectedDevices.length} Phone{connectedDevices.length > 1 ? 's' : ''} Ready
              </span>
            )}
          </div>

          {!hasPairedDevices ? (
            <div className="p-3 text-xs text-slate-600 space-y-1.5">
              <p className="font-semibold text-slate-800">No Phone Connected Yet</p>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Scan the QR code on the left with your phone camera. Once connected, 1-click will open the phone's camera shutter and beam photos straight to your Mac clipboard!
              </p>
            </div>
          ) : (
            <>

          {/* Device Picker if multiple */}
          {connectedDevices.length > 1 && (
            <div className="px-3 py-1.5 border-b border-slate-100 mb-1 space-y-1">
              <label htmlFor="device-picker-select" className="text-[11px] text-slate-600 font-medium">Target Device:</label>
              <select
                id="device-picker-select"
                aria-label="Target Device"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-slate-700"
              >
                <option value="">All Connected Phones</option>
                {connectedDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.deviceName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleSelectMode('photo')}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
              <Camera className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800">Take Photo</p>
              <p className="text-[11px] text-slate-500">Opens camera shutter directly</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMode('video')}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center shrink-0 mt-0.5">
              <Video className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800">Record Video Clip</p>
              <p className="text-[11px] text-slate-500">Records video with camera & mic</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMode('audio')}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
              <Mic className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800">Record Voice Note</p>
              <p className="text-[11px] text-slate-500">Records microphone audio memo</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectMode('document')}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
              <FileText className="w-3.5 h-3.5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-800">Choose Document / Files</p>
              <p className="text-[11px] text-slate-500">Document scanner or file gallery</p>
            </div>
          </button>
          </>
        )}
        </div>
      )}
    </div>
  );
}
