import React, { useEffect, useState, useMemo } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, RefreshCw, Smartphone, ShieldCheck, Wifi, Keyboard, Globe } from 'lucide-react';
import { ConnectionStatus } from './ConnectionStatus.js';
import { copyToClipboard } from '../utils/clipboard.js';
import type { SessionStateType } from '../../shared/constants.js';

import type { DeviceInfo } from '../../shared/socketTypes.js';

interface QRCodePanelProps {
  joinUrl: string;
  lanAddress: string;
  roomCode?: string;
  status: SessionStateType | 'idle';
  isRoomStarted?: boolean;
  receiverDeviceName?: string;
  connectedDevices?: DeviceInfo[];
  expiresAt?: string;
  networkMode?: 'local' | 'internet';
  publicUrl?: string | null;
  onRefresh: () => void;
  onOpenDiagnostics: () => void;
  onStartRoom?: () => void;
}

export const QRCodePanel: React.FC<QRCodePanelProps> = ({
  joinUrl,
  lanAddress,
  roomCode,
  status,
  isRoomStarted = false,
  receiverDeviceName,
  connectedDevices,
  expiresAt,
  networkMode = 'local',
  publicUrl,
  onRefresh,
  onOpenDiagnostics,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const effectiveUrl = useMemo(() => {
    if (!joinUrl) return '';
    if (networkMode === 'internet' && publicUrl) {
      return joinUrl.replace(/^https?:\/\/[^/]+/, publicUrl);
    }
    // If running on a cloud deployment (e.g. onrender.com, railway.app, or custom domain),
    // ensure the phone opens the public website origin rather than an internal container IP!
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname;
      const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
      const isPrivateIp = /^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname);
      if (!isLocalHost && !isPrivateIp) {
        try {
          const parsed = new URL(joinUrl, window.location.origin);
          return `${window.location.origin}${parsed.pathname}${parsed.search}`;
        } catch {
          return joinUrl;
        }
      }
    }
    return joinUrl;
  }, [joinUrl, networkMode, publicUrl]);

  useEffect(() => {
    if (!effectiveUrl) return;

    QRCode.toDataURL(effectiveUrl, {
      width: 256,
      margin: 1.5,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        setQrDataUrl(url);
        setQrError(null);
      })
      .catch((err) => {
        console.error('Failed to render QR code:', err);
        setQrError('Could not generate QR code');
      });
  }, [effectiveUrl]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(effectiveUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-900 text-base">Device Pairing</h2>
          </div>
          <ConnectionStatus
            status={status}
            deviceName={receiverDeviceName}
            deviceCount={connectedDevices?.length}
          />
        </div>

        <p className="text-xs text-slate-500 leading-relaxed mb-4">
          {networkMode === 'internet'
            ? 'Scan this QR code with any remote mobile phone on 4G/5G or PC anywhere in the world.'
            : 'Scan this QR code with any Android phone, iPhone, or tablet to connect without installing an app.'}
        </p>

        {/* QR Presentation */}
        <div className="relative mx-auto w-64 h-64 p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs flex items-center justify-center">
          {qrDataUrl && !qrError ? (
            <img
              src={qrDataUrl}
              alt="QR Code for local connection"
              className="w-full h-full object-contain rounded-lg"
            />
          ) : qrError ? (
            <p className="text-xs text-rose-500 text-center">{qrError}</p>
          ) : (
            <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          )}
        </div>

        {/* Dedicated Refresh QR Code Action */}
        <div className="mt-3 flex items-center justify-center">
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
            title="Generate a brand new QR code and room code"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
            <span>Refresh QR Code</span>
          </button>
        </div>

        {/* Internet Mode Information Banner (Phase 22) */}
        {networkMode === 'internet' && publicUrl && (
          <div className="mt-4 p-3 rounded-xl bg-purple-50/90 border border-purple-200/80 text-xs text-purple-900 space-y-1 animate-in fade-in">
            <div className="flex items-center gap-1.5 font-semibold text-purple-950">
              <Globe className="w-4 h-4 text-purple-600 shrink-0" />
              <span>Internet Mode Active</span>
            </div>
            <p className="text-[11px] text-purple-700/90 leading-relaxed">
              Transfer speed is determined by your internet upload bandwidth. Remote devices worldwide can connect using this QR code or room code.
            </p>
          </div>
        )}

        {/* Connected Devices List Tray */}
        {connectedDevices && connectedDevices.length > 0 && (
          <div className="mt-4 p-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl space-y-2 animate-in fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <span>Connected Devices ({connectedDevices.length})</span>
              </span>
              <span className="text-[10px] text-emerald-700 bg-emerald-100/90 px-2 py-0.5 rounded-full font-semibold">
                Online
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {connectedDevices.map((dev) => (
                <div
                  key={dev.deviceId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200/80 text-xs font-medium text-slate-800 shadow-xs"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{dev.deviceName}</span>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-emerald-700/80 pt-0.5">
              Multiple devices paired! Any file sent from Mac will be available to all connected phones.
            </p>
          </div>
        )}

        {/* URL Display and Copy */}
        {effectiveUrl && (
          <div className="mt-5">
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              {networkMode === 'internet' ? 'Public Internet URL (Worldwide):' : 'Or open manually on phone:'}
            </label>
            <div className="flex items-center gap-2">
              <div
                className="flex-1 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg text-xs font-mono text-slate-700 truncate select-all"
                title={effectiveUrl}
              >
                {effectiveUrl}
              </div>
              <button
                onClick={handleCopy}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                title="Copy URL"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* 6-Character Room Code Option - Only when Multi-User Room is started */}
        {isRoomStarted && roomCode && (
          <div className="mt-3.5 p-3 bg-slate-50/80 border border-slate-200/90 rounded-xl flex items-center justify-between animate-in fade-in">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Keyboard className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">Or type Room Code</p>
                <p className="text-xs font-mono font-bold text-slate-900 tracking-wider">
                  {roomCode.length === 6 ? `${roomCode.slice(0, 3)}-${roomCode.slice(3)}` : roomCode}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-medium text-slate-600 bg-white border border-slate-200 px-2 py-1 rounded-lg shadow-2xs">
              No camera needed
            </span>
          </div>
        )}
      </div>

      {/* Footer Info & Actions */}
      <div className="mt-6 pt-4 border-t border-slate-100 text-xs space-y-3">
        <div className="flex items-center justify-between text-slate-500">
          <span className="flex items-center gap-1.5">
            {networkMode === 'internet' ? (
              <>
                <Globe className="w-3.5 h-3.5 text-purple-600" />
                <span>Internet: Tunnel Online</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5 text-slate-400" />
                <span>LAN: {lanAddress || '192.168.x.x'}</span>
              </>
            )}
          </span>
          {isRoomStarted && roomCode && (
            <button
              onClick={onRefresh}
              className="flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium transition-colors cursor-pointer"
              title="Generate new pairing code"
            >
              <RefreshCw className="w-3 h-3" />
              <span>New Code</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-slate-400 text-[11px] flex items-center gap-1">
            {networkMode === 'internet' ? (
              <>
                <Globe className="w-3.5 h-3.5 text-purple-500" /> Encrypted Cloudflare Tunnel
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> Local Wi-Fi only (no internet)
              </>
            )}
          </span>
          {expiresAt ? (
            <span className="text-[11px] text-slate-400">
              Valid until {new Date(expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          ) : (
            <button
              onClick={onOpenDiagnostics}
              className="text-[11px] text-emerald-600 hover:text-emerald-700 underline font-medium"
            >
              Troubleshoot
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
