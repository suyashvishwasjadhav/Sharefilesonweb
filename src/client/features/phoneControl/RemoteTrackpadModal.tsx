import React, { useRef, useState, useCallback, useEffect } from 'react';
import { MousePointer, ChevronLeft, ChevronRight, Play, Square, X, Compass, ShieldAlert, Sliders } from 'lucide-react';
import { getSocket } from '../../services/socketClient.js';

interface RemoteTrackpadModalProps {
  isOpen: boolean;
  sessionId?: string;
  onClose: () => void;
  onPromptAccessibility?: () => void;
}

export const RemoteTrackpadModal: React.FC<RemoteTrackpadModalProps> = ({
  isOpen,
  sessionId,
  onClose,
  onPromptAccessibility,
}) => {
  const [clickFeedback, setClickFeedback] = useState<string | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(1.6);
  const [showPermHelp, setShowPermHelp] = useState<boolean>(false);

  const padRef = useRef<HTMLDivElement | null>(null);

  const triggerHaptic = useCallback((ms: number = 20) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {}
    }
  }, []);

  const sendKey = useCallback((key: 'left' | 'right' | 'space' | 'esc') => {
    if (!sessionId) return;
    triggerHaptic(30);
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:key', { sessionId, key });
    }
  }, [sessionId, triggerHaptic]);

  const lastClickTimeRef = useRef<number>(0);
  const sendClick = useCallback((button: 'left' | 'right' | 'double') => {
    if (!sessionId) return;
    const now = Date.now();
    if (now - lastClickTimeRef.current < 80) return;
    lastClickTimeRef.current = now;

    triggerHaptic(button === 'right' ? 35 : 20);
    setClickFeedback(button === 'right' ? 'Right Click' : button === 'double' ? 'Double Click' : 'Left Click');
    setTimeout(() => setClickFeedback(null), 600);

    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:click', { sessionId, button });
    }
  }, [sessionId, triggerHaptic]);

  const handlePromptAccessibility = useCallback(() => {
    if (!sessionId) return;
    triggerHaptic(40);
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:prompt_ax', { sessionId });
    }
    onPromptAccessibility?.();
    setShowPermHelp(true);
  }, [sessionId, triggerHaptic, onPromptAccessibility]);

  // Touch tracking references
  const touchStateRef = useRef<{
    activeId: number | null;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
    startTime: number;
    maxTouches: number;
    scrollLastY: number;
  }>({
    activeId: null,
    lastX: 0,
    lastY: 0,
    startX: 0,
    startY: 0,
    startTime: 0,
    maxTouches: 1,
    scrollLastY: 0,
  });

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  useEffect(() => {
    if (!isOpen) return;
    const pad = padRef.current;
    if (!pad) return;

    const handleNativeTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      const state = touchStateRef.current;
      state.maxTouches = Math.max(state.maxTouches, e.touches.length);

      if (e.touches.length === 1) {
        const t = e.touches[0];
        state.activeId = t.identifier;
        state.lastX = t.clientX;
        state.lastY = t.clientY;
        state.startX = t.clientX;
        state.startY = t.clientY;
        state.startTime = Date.now();
        state.maxTouches = 1;
      } else if (e.touches.length === 2) {
        state.scrollLastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      }
    };

    const handleNativeTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const sId = sessionIdRef.current;
      if (!sId) return;
      const socket = getSocket();
      if (!socket.connected) return;

      const state = touchStateRef.current;
      state.maxTouches = Math.max(state.maxTouches, e.touches.length);

      if (e.touches.length === 1) {
        // Single finger move - track the specific active finger
        let t = e.touches[0];
        if (state.activeId !== null) {
          const match = Array.from(e.touches).find((touch) => touch.identifier === state.activeId);
          if (match) t = match;
        }

        const rawDx = t.clientX - state.lastX;
        const rawDy = t.clientY - state.lastY;

        state.lastX = t.clientX;
        state.lastY = t.clientY;

        if (rawDx !== 0 || rawDy !== 0) {
          const dist = Math.hypot(rawDx, rawDy);
          // Natural acceleration curve: smooth sub-pixel precision for slow drags, boosted for swipes
          const sens = sensitivityRef.current;
          const speedBoost = Math.min(2.4, 1.0 + dist * 0.035);
          const dx = Math.round(rawDx * sens * speedBoost);
          const dy = Math.round(rawDy * sens * speedBoost);

          if (dx !== 0 || dy !== 0) {
            socket.emit('trackpad:move', { sessionId: sId, dx, dy });
          }
        }
      } else if (e.touches.length === 2) {
        // Two-finger scroll
        const avgY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const deltaY = avgY - state.scrollLastY;
        state.scrollLastY = avgY;

        if (Math.abs(deltaY) > 0.8) {
          const scrollDy = Math.round(deltaY * -1.4);
          if (scrollDy !== 0) {
            socket.emit('trackpad:scroll', { sessionId: sId, dy: scrollDy });
          }
        }
      }
    };

    const handleNativeTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      const state = touchStateRef.current;
      const elapsed = Date.now() - state.startTime;
      const movedDist = Math.hypot(state.lastX - state.startX, state.lastY - state.startY);

      // Check for clean tap (< 350ms with travel < 20px for natural phone taps)
      if (e.touches.length === 0 && elapsed < 350 && movedDist < 20) {
        if (state.maxTouches >= 2) {
          sendClick('right');
        } else {
          sendClick('left');
        }
      }

      if (e.touches.length === 0) {
        state.activeId = null;
        state.maxTouches = 1;
      }
    };

    // Attach non-passive native listeners to guarantee zero browser gesture lag
    pad.addEventListener('touchstart', handleNativeTouchStart, { passive: false });
    pad.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    pad.addEventListener('touchend', handleNativeTouchEnd, { passive: false });
    pad.addEventListener('touchcancel', handleNativeTouchEnd, { passive: false });

    return () => {
      pad.removeEventListener('touchstart', handleNativeTouchStart);
      pad.removeEventListener('touchmove', handleNativeTouchMove);
      pad.removeEventListener('touchend', handleNativeTouchEnd);
      pad.removeEventListener('touchcancel', handleNativeTouchEnd);
    };
  }, [isOpen, sendClick]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white select-none animate-in fade-in duration-200 h-[100dvh] overflow-hidden">
      {/* Top Bar */}
      <div className="p-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between border-b border-slate-800 bg-slate-900/95 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <span>Wireless Trackpad</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </h3>
            <p className="text-[11px] text-slate-400">Glide to steer • Tap to click • 2-finger scroll</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Sensitivity cycle */}
          <button
            type="button"
            onClick={() => setSensitivity((prev) => (prev === 1.2 ? 1.6 : prev === 1.6 ? 2.2 : 1.2))}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-300 flex items-center gap-1 border border-slate-700 cursor-pointer"
            title="Adjust pointer speed"
          >
            <Sliders className="w-3 h-3 text-teal-400" />
            <span>{sensitivity}x</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Permission helper banner */}
      {showPermHelp && (
        <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-amber-300 text-[11px] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span>If prompt appeared on Mac, toggle on Terminal in Accessibility settings.</span>
          </div>
          <button
            type="button"
            onClick={() => setShowPermHelp(false)}
            className="text-amber-400 font-bold ml-2 underline cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Main Touch Trackpad Surface */}
      <div
        ref={padRef}
        className="flex-1 relative bg-gradient-to-b from-slate-900 to-slate-950 touch-none flex flex-col items-center justify-center cursor-crosshair overflow-hidden"
      >
        {/* Subtle touch surface grid dots */}
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />

        {clickFeedback ? (
          <div className="px-5 py-2.5 rounded-2xl bg-teal-500 text-slate-950 font-black text-sm shadow-2xl animate-in zoom-in-90 duration-100">
            {clickFeedback}
          </div>
        ) : (
          <div className="text-center space-y-2 pointer-events-none opacity-40 px-4">
            <MousePointer className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-xs font-semibold text-slate-300">Glide finger smoothly across surface</p>
            <p className="text-[10px] text-slate-400">1-finger glide = move • Tap = click • 2-finger drag = scroll</p>
          </div>
        )}
      </div>

      {/* Dedicated Physical Mouse Buttons (Instant Touch & Click) */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-900/95 border-t border-slate-800 grid grid-cols-3 gap-2 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            sendClick('left');
          }}
          onClick={() => sendClick('left')}
          className="min-h-[46px] py-2 px-1 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-slate-100 text-xs font-bold transition-all border border-slate-700/80 cursor-pointer shadow-xs active:scale-95 touch-manipulation flex flex-col items-center justify-center gap-0.5"
        >
          <span className="text-emerald-400 text-[10px] uppercase font-mono tracking-wider">Primary</span>
          <span>Left Click</span>
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            sendClick('double');
          }}
          onClick={() => sendClick('double')}
          className="min-h-[46px] py-2 px-1 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-teal-600 text-slate-100 text-xs font-bold transition-all border border-slate-700/80 cursor-pointer shadow-xs active:scale-95 touch-manipulation flex flex-col items-center justify-center gap-0.5"
        >
          <span className="text-teal-400 text-[10px] uppercase font-mono tracking-wider">2x Tap</span>
          <span>Double Click</span>
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            sendClick('right');
          }}
          onClick={() => sendClick('right')}
          className="min-h-[46px] py-2 px-1 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-indigo-600 text-slate-100 text-xs font-bold transition-all border border-slate-700/80 cursor-pointer shadow-xs active:scale-95 touch-manipulation flex flex-col items-center justify-center gap-0.5"
        >
          <span className="text-indigo-400 text-[10px] uppercase font-mono tracking-wider">Secondary</span>
          <span>Right Click</span>
        </button>
      </div>

      {/* Presentation Clicker & Slide Toolbar */}
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-slate-900 border-t border-slate-800 shrink-0 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 px-1">
          <span>Presentation Clicker</span>
          <button
            type="button"
            onClick={handlePromptAccessibility}
            className="text-[10px] text-teal-400 hover:underline cursor-pointer"
          >
            Fix Mac Clicks (Request Permission)
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {/* Prev Slide */}
          <button
            type="button"
            onClick={() => sendKey('left')}
            className="py-3 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border border-slate-700/80 font-bold text-xs"
          >
            <ChevronLeft className="w-5 h-5 text-teal-400" />
            <span>Prev</span>
          </button>

          {/* Next Slide */}
          <button
            type="button"
            onClick={() => sendKey('right')}
            className="py-3 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border border-slate-700/80 font-bold text-xs"
          >
            <ChevronRight className="w-5 h-5 text-teal-400" />
            <span>Next</span>
          </button>

          {/* Space / Play / Pause */}
          <button
            type="button"
            onClick={() => sendKey('space')}
            className="py-3 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border border-slate-700/80 font-bold text-xs"
          >
            <Play className="w-4 h-4 text-emerald-400" />
            <span>Space</span>
          </button>

          {/* Esc */}
          <button
            type="button"
            onClick={() => sendKey('esc')}
            className="py-3 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 active:scale-95 transition-all flex flex-col items-center justify-center gap-1 cursor-pointer border border-slate-700/80 font-bold text-xs"
          >
            <Square className="w-3.5 h-3.5 text-rose-400" />
            <span>Esc</span>
          </button>
        </div>
      </div>
    </div>
  );
};
