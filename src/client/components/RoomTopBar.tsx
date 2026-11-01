import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Copy,
  Check,
  Radio,
  Users,
  Power,
  LogOut,
  Laptop,
  Smartphone,
  ShieldCheck,
  Shield,
  Share2,
  Wifi,
  Globe,
  Loader2,
  Keyboard,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { SessionStateType } from '../../shared/constants.js';
import { copyToClipboard } from '../utils/clipboard.js';

interface RoomTopBarProps {
  roomCode?: string;
  isRoomStarted?: boolean;
  role: 'host' | 'guest';
  status: SessionStateType | 'connecting' | 'disconnected' | 'idle';
  connectedCount?: number;
  roomMode?: 'admin' | 'open';
  networkMode?: 'local' | 'internet';
  isTunnelStarting?: boolean;
  onToggleMode?: (newMode: 'admin' | 'open') => void | Promise<void>;
  onToggleNetworkMode?: (newMode: 'local' | 'internet') => void | Promise<void>;
  onOpenDiagnostics?: () => void;
  onOpenJoinModal?: () => void;
  onStartRoom?: () => void;
  onLeaveOrEnd?: () => void;
}

export const RoomTopBar: React.FC<RoomTopBarProps> = ({
  roomCode,
  isRoomStarted = false,
  role,
  status,
  connectedCount = 0,
  roomMode = 'admin',
  networkMode = 'local',
  isTunnelStarting = false,
  onToggleMode,
  onToggleNetworkMode,
  onOpenDiagnostics,
  onOpenJoinModal,
  onStartRoom,
  onLeaveOrEnd,
}) => {
  const [isRevealed, setIsRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pendingModeSwitch, setPendingModeSwitch] = useState<'admin' | 'open' | null>(null);
  const [pendingNetworkSwitch, setPendingNetworkSwitch] = useState<'local' | 'internet' | null>(null);
  const [isModeSwitching, setIsModeSwitching] = useState(false);
  const [isTunnelStopping, setIsTunnelStopping] = useState(false);

  const isTunnelLoading = isTunnelStarting || isTunnelStopping;

  const handleConfirmModeSwitch = async () => {
    if (!pendingModeSwitch) return;
    const targetMode = pendingModeSwitch;
    setPendingModeSwitch(null);
    setIsModeSwitching(true);
    try {
      await onToggleMode?.(targetMode);
      await new Promise((resolve) => setTimeout(resolve, 400));
    } finally {
      setIsModeSwitching(false);
    }
  };

  const handleConfirmNetworkSwitch = async () => {
    if (!pendingNetworkSwitch) return;
    const targetNetwork = pendingNetworkSwitch;
    setPendingNetworkSwitch(null);
    if (targetNetwork === 'local') {
      setIsTunnelStopping(true);
      try {
        await onToggleNetworkMode?.('local');
      } finally {
        setIsTunnelStopping(false);
      }
    } else {
      await onToggleNetworkMode?.('internet');
    }
  };

  // Format code as XXX-XXX for display
  const formattedCode = React.useMemo(() => {
    if (!roomCode) return '';
    const clean = roomCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (clean.length === 6) {
      return `${clean.slice(0, 3)}-${clean.slice(3)}`;
    }
    return clean;
  }, [roomCode]);

  const handleCopy = async () => {
    if (!formattedCode) return;
    const ok = await copyToClipboard(formattedCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getStatusBadge = () => {
    if (!isRoomStarted) {
      if (status === 'paired') {
        return {
          label: role === 'guest' ? 'Connected' : 'Solo Paired',
          dotClass: 'bg-emerald-500',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        };
      }
      return {
        label: role === 'guest' ? 'Connecting...' : 'Solo Mode',
        dotClass: status === 'connecting' ? 'bg-sky-500 animate-pulse' : 'bg-slate-400',
        badgeClass: status === 'connecting' ? 'bg-sky-50 text-sky-700 border-sky-200/80' : 'bg-slate-100 text-slate-600 border-slate-200/80',
      };
    }
    switch (status) {
      case 'paired':
        return {
          label: role === 'guest' ? 'Connected' : 'Active Room',
          dotClass: 'bg-emerald-500',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
        };
      case 'waiting':
        return {
          label: role === 'guest' ? 'Waiting for Host' : 'Waiting for Peers',
          dotClass: 'bg-amber-500 animate-pulse',
          badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
        };
      case 'connecting':
        return {
          label: 'Connecting...',
          dotClass: 'bg-sky-500 animate-pulse',
          badgeClass: 'bg-sky-50 text-sky-700 border-sky-200/80',
        };
      case 'idle':
        return {
          label: 'Ready to Host',
          dotClass: 'bg-slate-400',
          badgeClass: 'bg-slate-100 text-slate-600 border-slate-200/80',
        };
      case 'revoked':
        return {
          label: 'Room Closed',
          dotClass: 'bg-rose-500',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
        };
      case 'expired':
      case 'disconnected':
      default:
        return {
          label: status === 'expired' ? 'Expired' : 'Offline',
          dotClass: 'bg-rose-500',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
        };
    }
  };

  const statusBadge = getStatusBadge();
  const isRoomActive = Boolean(
    isRoomStarted &&
    roomCode &&
    status !== 'revoked' &&
    status !== 'idle' &&
    status !== 'expired' &&
    status !== 'disconnected'
  );

  return (
    <>
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-20 shadow-xs">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 w-full">
        {/* Left: Brand & Local Wi-Fi Info */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shadow-xs tracking-tight shrink-0">
            LS
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-semibold text-slate-900 leading-tight">LocalSend Web</h1>
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5 font-medium">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>Offline Local Transfer</span>
            </p>
          </div>
        </div>

        {/* Center: Discreet Masked Room Code Bar - Only when room is actively running */}
        {isRoomActive && (
          <div className={`items-center gap-2 bg-slate-50 border border-slate-200/90 rounded-xl px-3 py-1.5 shadow-2xs ${role === 'guest' ? 'hidden sm:flex' : 'flex'}`}>
            <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider hidden md:inline">
              Room Code
            </span>

            <div className="flex items-center gap-1 font-mono text-xs sm:text-sm font-semibold text-slate-800 tracking-wider bg-white px-2.5 py-0.5 rounded-lg border border-slate-200/60 shadow-2xs min-w-[76px] justify-center select-none">
              {isRevealed ? (
                <span>{formattedCode}</span>
              ) : (
                <span className="tracking-[0.25em] text-slate-400">••••••</span>
              )}
            </div>

            {/* Toggle Eye Reveal */}
            <button
              onClick={() => setIsRevealed((prev) => !prev)}
              aria-label={isRevealed ? 'Hide room code' : 'Reveal room code'}
              className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
              title={isRevealed ? 'Hide code' : 'Reveal code'}
            >
              {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>

            {/* 1-Click Copy */}
            <div className="relative">
              <button
                onClick={handleCopy}
                aria-label="Copy room code"
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors flex items-center justify-center cursor-pointer"
                title="Copy code"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              {copied && (
                <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 text-[10px] bg-slate-900 text-white font-medium px-2 py-0.5 rounded shadow-sm whitespace-nowrap animate-fade-in z-30">
                  Copied!
                </span>
              )}
            </div>
          </div>
        )}

        {/* Right: Status Pill & Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Active Status Pill */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${statusBadge.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass}`}></span>
            <span>{statusBadge.label}</span>
          </div>

          {/* Join Room Button (Phase 18 Code Entry) */}
          {onOpenJoinModal && (
            <button
              type="button"
              onClick={onOpenJoinModal}
              className="text-xs text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-slate-200/90 transition-colors flex items-center gap-1.5 font-medium cursor-pointer"
              title="Join an existing room by entering code"
            >
              <Keyboard className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Join Room</span>
            </button>
          )}

          {/* Start Room Button in Header (if idle or revoked) */}
          {!isRoomActive && onStartRoom && (
            <button
              type="button"
              onClick={onStartRoom}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 font-semibold shadow-xs cursor-pointer"
              title="Start a new local room"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Start Room</span>
            </button>
          )}

          {/* Connected Device Count Pill */}
          {isRoomActive && connectedCount > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-100/90 text-slate-700 border border-slate-200/80 px-2.5 py-1 rounded-lg text-xs font-medium">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>{connectedCount}</span>
              <span className="hidden sm:inline">connected</span>
            </div>
          )}

          {/* Role Indicator Badge */}
          {isRoomActive && (
            <div className="hidden sm:flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100/80 border border-slate-200/60 px-2 py-1 rounded-lg">
              {role === 'host' ? (
                <>
                  <Laptop className="w-3 h-3 text-slate-600" />
                  <span>Host</span>
                </>
              ) : (
                <>
                  <Smartphone className="w-3 h-3 text-slate-600" />
                  <span>Guest</span>
                </>
              )}
            </div>
          )}

          {/* Room Permission Mode Switcher / Badge */}
          {isRoomActive && role === 'host' ? (
            <button
              type="button"
              onClick={() => {
                if (isModeSwitching) return;
                setPendingModeSwitch(roomMode === 'admin' ? 'open' : 'admin');
              }}
              disabled={isModeSwitching}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-85 ${
                roomMode === 'admin'
                  ? 'bg-indigo-50/90 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100'
                  : 'bg-teal-50/90 text-teal-700 border-teal-200/80 hover:bg-teal-100'
              }`}
              title={
                roomMode === 'admin'
                  ? 'Admin Mode: Host approves all broadcasts. Click to switch to Open Room.'
                  : 'Open Mode: Anyone can broadcast freely. Click to switch to Admin Mode.'
              }
            >
              {isModeSwitching ? (
                <>
                  <Loader2 className={`w-3.5 h-3.5 animate-spin ${roomMode === 'admin' ? 'text-indigo-600' : 'text-teal-600'}`} />
                  <span className="hidden sm:inline">Updating...</span>
                </>
              ) : roomMode === 'admin' ? (
                <>
                  <Shield className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Admin Mode</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-teal-600" />
                  <span className="hidden sm:inline">Open Room</span>
                </>
              )}
            </button>
          ) : isRoomActive && role === 'guest' ? (
            <div
              className={`hidden sm:flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg border ${
                roomMode === 'admin'
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                  : 'bg-teal-50 text-teal-700 border-teal-200/80'
              }`}
            >
              {roomMode === 'admin' ? (
                <>
                  <Shield className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Admin Mode</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-teal-600" />
                  <span>Open Sharing</span>
                </>
              )}
            </div>
          ) : null}

          {/* Network Mode Switcher (Phase 22): Local Wi-Fi vs Internet Mode */}
          {isRoomActive && role === 'host' && onToggleNetworkMode ? (
            <button
              type="button"
              onClick={() => {
                if (isTunnelLoading) return;
                setPendingNetworkSwitch(networkMode === 'local' ? 'internet' : 'local');
              }}
              disabled={isTunnelLoading}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors shadow-2xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-85 ${
                networkMode === 'internet'
                  ? 'bg-purple-50/90 text-purple-700 border-purple-200/80 hover:bg-purple-100'
                  : 'bg-emerald-50/90 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100'
              }`}
              title={
                networkMode === 'internet'
                  ? 'Internet Mode Active: Remote devices worldwide can connect using Cloudflare Tunnel. Click to return to Local Wi-Fi.'
                  : 'Local Wi-Fi Mode: Pure offline local network transfers. Click to launch Cloudflare Tunnel for Internet Mode.'
              }
            >
              {isTunnelLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />
                  <span className="hidden sm:inline">
                    {isTunnelStarting ? 'Starting Tunnel...' : 'Stopping Tunnel...'}
                  </span>
                </>
              ) : networkMode === 'internet' ? (
                <>
                  <Globe className="w-3.5 h-3.5 text-purple-600" />
                  <span className="hidden sm:inline">Internet Mode</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Local Wi-Fi</span>
                </>
              )}
            </button>
          ) : isRoomActive && role === 'guest' && networkMode === 'internet' ? (
            <div className="hidden sm:flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg border bg-purple-50 text-purple-700 border-purple-200/80">
              <Globe className="w-3.5 h-3.5 text-purple-600" />
              <span>Internet</span>
            </div>
          ) : null}

          {/* Network Diagnostics */}
          {isRoomActive && onOpenDiagnostics && (
            <button
              onClick={onOpenDiagnostics}
              className="text-xs text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200/80 hover:bg-slate-50 transition-colors flex items-center gap-1.5 font-medium cursor-pointer"
              title="Network Diagnostics"
            >
              <Radio className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden md:inline">Network</span>
            </button>
          )}

          {/* Leave / End Room Action - Only when room is active */}
          {isRoomActive && onLeaveOrEnd && (
            <button
              onClick={onLeaveOrEnd}
              className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200/60 transition-colors flex items-center gap-1.5 font-medium cursor-pointer"
              title={role === 'host' ? 'End Session for All' : 'Leave Session'}
            >
              {role === 'host' ? (
                <>
                  <Power className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">End Room</span>
                </>
              ) : (
                <>
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Leave</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </header>

    {/* Mode Switch Confirmation Modal */}
    {pendingModeSwitch && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mode-switch-title"
      >
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200/80 max-w-md w-full overflow-hidden animate-scale-in">
          <div className="p-6 pb-4">
            <div className="flex items-center justify-between mb-4">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center border ${
                  pendingModeSwitch === 'open'
                    ? 'bg-teal-50 text-teal-600 border-teal-200/60'
                    : 'bg-indigo-50 text-indigo-600 border-indigo-200/60'
                }`}
              >
                {pendingModeSwitch === 'open' ? (
                  <Share2 className="w-5 h-5 text-teal-600" />
                ) : (
                  <Shield className="w-5 h-5 text-indigo-600" />
                )}
              </div>
              <button
                type="button"
                onClick={() => setPendingModeSwitch(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 id="mode-switch-title" className="text-lg font-semibold text-slate-900 leading-snug">
              {pendingModeSwitch === 'open'
                ? 'Switch to Open Room Mode?'
                : 'Switch to Admin Approval Mode?'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {pendingModeSwitch === 'open'
                ? 'In Open Room Mode, any connected guest device can broadcast files to everyone in the room without requiring host approval.'
                : 'In Admin Mode, connected guest devices must request approval before they can broadcast files to other participants in the room.'}
            </p>

            <div
              className={`mt-4 flex items-center gap-2.5 p-3 rounded-xl border text-xs font-medium ${
                pendingModeSwitch === 'open'
                  ? 'bg-teal-50 border-teal-200/70 text-teal-900'
                  : 'bg-indigo-50 border-indigo-200/70 text-indigo-900'
              }`}
            >
              {pendingModeSwitch === 'open' ? (
                <>
                  <Share2 className="w-4 h-4 shrink-0 text-teal-600" />
                  <span>All connected guests will gain immediate file broadcasting access.</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 shrink-0 text-indigo-600" />
                  <span>Host oversight is enabled. You will review each broadcast request.</span>
                </>
              )}
            </div>
          </div>

          <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setPendingModeSwitch(null)}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleConfirmModeSwitch}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer ${
                pendingModeSwitch === 'open'
                  ? 'bg-teal-600 hover:bg-teal-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {pendingModeSwitch === 'open' ? (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Switch to Open Mode</span>
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5" />
                  <span>Switch to Admin Mode</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Network / Tunnel Switch Confirmation Modal */}
    {pendingNetworkSwitch && (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tunnel-switch-title"
      >
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200/80 max-w-md w-full overflow-hidden animate-scale-in">
          <div className="p-6 pb-4">
            <div className="flex items-center justify-between mb-4">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center border ${
                  pendingNetworkSwitch === 'internet'
                    ? 'bg-purple-50 text-purple-600 border-purple-200/60'
                    : 'bg-emerald-50 text-emerald-600 border-emerald-200/60'
                }`}
              >
                {pendingNetworkSwitch === 'internet' ? (
                  <Globe className="w-5 h-5 text-purple-600" />
                ) : (
                  <Wifi className="w-5 h-5 text-emerald-600" />
                )}
              </div>
              <button
                type="button"
                onClick={() => setPendingNetworkSwitch(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 id="tunnel-switch-title" className="text-lg font-semibold text-slate-900 leading-snug">
              {pendingNetworkSwitch === 'internet'
                ? 'Enable Internet Sharing Mode?'
                : 'Revert to Local Wi-Fi Mode?'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {pendingNetworkSwitch === 'internet'
                ? 'Internet Mode spins up an encrypted Cloudflare Quick Tunnel so remote devices worldwide can connect using cellular or different Wi-Fi networks.'
                : 'This will terminate the Cloudflare Quick Tunnel and restrict file sharing strictly to devices on your current local Wi-Fi network.'}
            </p>

            <div
              className={`mt-4 flex items-center gap-2.5 p-3 rounded-xl border text-xs font-medium ${
                pendingNetworkSwitch === 'internet'
                  ? 'bg-purple-50 border-purple-200/70 text-purple-900'
                  : 'bg-amber-50 border-amber-200/70 text-amber-900'
              }`}
            >
              {pendingNetworkSwitch === 'internet' ? (
                <>
                  <ShieldCheck className="w-4 h-4 shrink-0 text-purple-600" />
                  <span>Transfers are end-to-end encrypted with zero cloud storage.</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>Any remote guest devices currently connected via tunnel will be disconnected.</span>
                </>
              )}
            </div>
          </div>

          <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setPendingNetworkSwitch(null)}
              className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleConfirmNetworkSwitch}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer ${
                pendingNetworkSwitch === 'internet'
                  ? 'bg-purple-600 hover:bg-purple-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {pendingNetworkSwitch === 'internet' ? (
                <>
                  <Globe className="w-3.5 h-3.5" />
                  <span>Enable Internet Mode</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Revert to Local Wi-Fi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    )}
  </>
);
};

