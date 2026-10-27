import React from 'react';
import { Mic, MicOff, Lock, Unlock, PhoneOff, Radio, Volume2 } from 'lucide-react';

interface WalkieTalkieViewProps {
  peerName: string;
  isTalking: boolean;
  isPeerTalking: boolean;
  isHandsFreeLocked: boolean;
  localAudioLevel: number;
  remoteAudioLevel: number;
  onStartTalking: () => void;
  onStopTalking: () => void;
  onToggleHandsFree: () => void;
  onEndCall: () => void;
}

export const WalkieTalkieView: React.FC<WalkieTalkieViewProps> = ({
  peerName,
  isTalking,
  isPeerTalking,
  isHandsFreeLocked,
  localAudioLevel,
  remoteAudioLevel,
  onStartTalking,
  onStopTalking,
  onToggleHandsFree,
  onEndCall,
}) => {
  // Generate visualizer bars based on active audio level
  const activeLevel = isTalking ? localAudioLevel : isPeerTalking ? remoteAudioLevel : 0;
  const barHeights = [
    Math.max(15, activeLevel * 0.4),
    Math.max(20, activeLevel * 0.7),
    Math.max(25, activeLevel * 1.0),
    Math.max(30, activeLevel * 0.85),
    Math.max(20, activeLevel * 0.5),
  ];

  return (
    <div className="flex flex-col items-center justify-between p-6 bg-slate-900 text-white rounded-2xl shadow-xl border border-slate-800 min-h-[420px] select-none">
      {/* Top Status Header */}
      <div className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            Connected to <strong className="text-white font-bold">{peerName}</strong>
          </span>
        </div>

        <span className="text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded bg-slate-800 text-emerald-400 border border-slate-700">
          Sub-15ms LAN Audio
        </span>
      </div>

      {/* Center Speaking Status & Audio Visualizer */}
      <div className="flex flex-col items-center justify-center my-6 text-center">
        {/* Dynamic Equalizer Bars */}
        <div className="flex items-end justify-center gap-1.5 h-12 mb-4">
          {barHeights.map((h, i) => (
            <div
              key={i}
              style={{ height: `${h}%` }}
              className={`w-1.5 rounded-full transition-all duration-75 ${
                isTalking
                  ? 'bg-amber-400 shadow-sm shadow-amber-400/50'
                  : isPeerTalking
                  ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50'
                  : 'bg-slate-700'
              }`}
            />
          ))}
        </div>

        {/* Dynamic Status Text */}
        {isTalking ? (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold tracking-wide uppercase">
            <Mic className="w-3.5 h-3.5 animate-pulse" />
            Transmitting...
          </div>
        ) : isPeerTalking ? (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold tracking-wide uppercase">
            <Volume2 className="w-3.5 h-3.5 animate-bounce" />
            {peerName} is speaking...
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 text-slate-400 text-xs font-medium">
            <span>Ready • Hold button below to speak</span>
          </div>
        )}
      </div>

      {/* Giant Push-To-Talk (PTT) Button */}
      <div className="relative my-2">
        {/* Outer radial ripple rings when talking */}
        {isTalking && (
          <div className="absolute inset-0 rounded-full bg-amber-500/30 animate-ping -z-10" />
        )}
        {isPeerTalking && (
          <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-pulse -z-10" />
        )}

        <button
          type="button"
          onMouseDown={onStartTalking}
          onMouseUp={onStopTalking}
          onTouchStart={(e) => {
            e.preventDefault();
            onStartTalking();
          }}
          onTouchEnd={(e) => {
            e.preventDefault();
            onStopTalking();
          }}
          className={`w-36 h-36 rounded-full flex flex-col items-center justify-center gap-2 shadow-2xl transition-all duration-150 cursor-pointer active:scale-95 ${
            isTalking
              ? 'bg-gradient-to-tr from-amber-600 to-amber-500 text-white ring-8 ring-amber-400/30 shadow-amber-500/40'
              : isPeerTalking
              ? 'bg-slate-800 text-slate-400 ring-4 ring-emerald-500/20'
              : 'bg-gradient-to-tr from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-emerald-500/30 ring-4 ring-emerald-500/20'
          }`}
        >
          {isTalking ? (
            <>
              <Mic className="w-12 h-12 animate-pulse" />
              <span className="text-[11px] font-black uppercase tracking-wider">TALKING</span>
            </>
          ) : (
            <>
              <MicOff className="w-10 h-10 opacity-90" />
              <span className="text-[11px] font-bold uppercase tracking-wider">HOLD TO TALK</span>
            </>
          )}
        </button>
      </div>

      {/* Bottom Controls (Hands-free lock & End Call) */}
      <div className="w-full flex items-center justify-between pt-6 border-t border-slate-800 mt-4">
        {/* Hands-Free Mic Lock Button */}
        <button
          type="button"
          onClick={onToggleHandsFree}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isHandsFreeLocked
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
          }`}
        >
          {isHandsFreeLocked ? (
            <>
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Mic Locked Open</span>
            </>
          ) : (
            <>
              <Unlock className="w-3.5 h-3.5" />
              <span>Lock Open (Hands-Free)</span>
            </>
          )}
        </button>

        {/* End Call Button */}
        <button
          type="button"
          onClick={onEndCall}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900 border border-rose-800/60 transition-colors cursor-pointer"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          <span>Disconnect</span>
        </button>
      </div>
    </div>
  );
};
