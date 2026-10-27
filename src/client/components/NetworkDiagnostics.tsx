import React, { useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient.js';
import { formatBytes } from '../utils/formatBytes.js';
import { X, CheckCircle2, AlertCircle, RefreshCw, Copy, Check, Server, Network, HardDrive, ShieldAlert } from 'lucide-react';
import type { HealthResponse } from '../../shared/apiTypes.js';
import type { SessionStateType } from '../../shared/constants.js';
import { copyToClipboard } from '../utils/clipboard.js';

interface NetworkDiagnosticsProps {
  isOpen: boolean;
  onClose: () => void;
  sessionStatus: SessionStateType | 'idle';
  pairedDeviceName?: string;
  advertisedUrl: string;
}

export const NetworkDiagnostics: React.FC<NetworkDiagnosticsProps> = ({
  isOpen,
  onClose,
  sessionStatus,
  pairedDeviceName,
  advertisedUrl,
}) => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [copiedChecklist, setCopiedChecklist] = useState<boolean>(false);

  const fetchDiagnostics = async () => {
    setLoading(true);
    try {
      const data = await apiClient.getHealth();
      setHealth(data);
    } catch (err) {
      console.error('Failed to fetch diagnostics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiagnostics();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const checklistText = `LocalSend Web Troubleshooting Checklist:
1. Make sure Mac and Android are connected to the SAME Wi-Fi network or Mobile Hotspot.
2. If using Android Hotspot, check if Mac is connected to phone's hotspot.
3. Check Mac Firewall: Ensure Node / Terminal allows incoming connections (System Settings -> Network -> Firewall).
4. Some router APs isolate client devices (AP Isolation). If connection fails, test using a shared phone hotspot.
5. Advertised LAN Address: ${advertisedUrl}
6. Server Health Status: ${health?.status || 'checking...'}`;

  const copyChecklist = async () => {
    const ok = await copyToClipboard(checklistText);
    if (ok) {
      setCopiedChecklist(true);
      setTimeout(() => setCopiedChecklist(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Network & System Diagnostics</h3>
              <p className="text-xs text-slate-500">Live connection and local environment status</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5 text-xs">
          {/* Key Metrics */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-slate-400 block mb-1">Server Status</span>
              <div className="flex items-center gap-1.5 font-medium text-slate-800">
                {health?.status === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-500" />
                )}
                <span>Listening (Port {health?.port || 4173})</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-slate-400 block mb-1">Phone Connection</span>
              <div className="flex items-center gap-1.5 font-medium text-slate-800">
                {sessionStatus === 'paired' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="truncate">{pairedDeviceName || 'Connected'}</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                    <span>Not Paired</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Network Details */}
          <div className="space-y-2">
            <h4 className="font-semibold text-slate-700 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-slate-500" /> Discovered LAN Addresses
            </h4>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 font-mono text-[11px] space-y-1">
              <div>Primary URL: <span className="text-emerald-700 font-semibold">{advertisedUrl}</span></div>
              {health?.lanAddresses && health.lanAddresses.length > 0 && (
                <div className="text-slate-500">
                  Candidate IPs: {health.lanAddresses.join(', ')}
                </div>
              )}
            </div>
          </div>

          {/* Storage Details */}
          {health?.storageAvailableBytes !== undefined && (
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-700 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-slate-500" /> Available Host Disk Space
              </h4>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 font-mono text-[11px]">
                Free Disk Space: <span className="text-slate-800 font-semibold">{formatBytes(health.storageAvailableBytes)}</span>
              </div>
            </div>
          )}

          {/* Troubleshooting Checklist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-slate-700 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" /> Troubleshooting Guide
              </h4>
              <button
                onClick={copyChecklist}
                className="text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1 text-[11px]"
              >
                {copiedChecklist ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copiedChecklist ? 'Copied' : 'Copy Guide'}
              </button>
            </div>
            <ul className="list-disc list-inside space-y-1 text-slate-600 bg-amber-50/50 border border-amber-200/50 rounded-xl p-3 leading-relaxed">
              <li>Both devices must be on the <strong>same Wi-Fi or hotspot</strong> network.</li>
              <li>If Mac asks to allow incoming network connections, click <strong>Allow</strong>.</li>
              <li>Some mobile hotspots block local routing between phone and laptop (AP Isolation). If the phone cannot open the URL, test using a shared router or third device hotspot.</li>
              <li>Transfers travel 100% locally through Wi-Fi — zero data is uploaded to any cloud.</li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/60 rounded-b-2xl">
          <button
            onClick={fetchDiagnostics}
            disabled={loading}
            className="text-xs text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-check</span>
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white font-medium text-xs rounded-lg transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
