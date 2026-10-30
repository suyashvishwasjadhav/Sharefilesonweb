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
  const [sensitivity, setSensitivity] = useState<number>(1.8);
  const [showPermHelp, setShowPermHelp] = useState<boolean>(false);

  const touchStartRef = useRef<{ x: number; y: number; time: number; touches: number }>({
    x: 0,
    y: 0,
    time: 0,
    touches: 0,
  });
  const lastTouchRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pendingMoveRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const pendingScrollRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);

  const triggerHaptic = useCallback((ms: number = 20) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {}
    }
  }, []);

  const flushMoveEvents = useCallback(() => {
    if (!sessionId) return;
    const socket = getSocket();
    if (!socket.connected) return;

    if (pendingMoveRef.current.dx !== 0 || pendingMoveRef.current.dy !== 0) {
      socket.emit('trackpad:move', {
        sessionId,
        dx: Math.round(pendingMoveRef.current.dx),
        dy: Math.round(pendingMoveRef.current.dy),
      });
      pendingMoveRef.current = { dx: 0, dy: 0 };
    }

    if (pendingScrollRef.current !== 0) {
      socket.emit('trackpad:scroll', {
        sessionId,
        dy: Math.round(pendingScrollRef.current),
      });
      pendingScrollRef.current = 0;
    }

    rafIdRef.current = null;
  }, [sessionId]);

  const scheduleFlush = useCallback(() => {
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(flushMoveEvents);
    }
  }, [flushMoveEvents]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const sendKey = useCallback((key: 'left' | 'right' | 'space' | 'esc') => {
    if (!sessionId) return;
    triggerHaptic(30);
    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:key', { sessionId, key });
    }
  }, [sessionId, triggerHaptic]);

  const sendClick = useCallback((button: 'left' | 'right' | 'double') => {
    if (!sessionId) return;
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

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 0) return;
    const t = e.touches[0];
    touchStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      touches: e.touches.length,
    };
    lastTouchRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!sessionId || e.touches.length === 0) return;
    const t = e.touches[0];
    const rawDx = (t.clientX - lastTouchRef.current.x) * sensitivity;
    const rawDy = (t.clientY - lastTouchRef.current.y) * sensitivity;

    lastTouchRef.current = { x: t.clientX, y: t.clientY };

    if (e.touches.length >= 2) {
      // 2 finger scroll
      pendingScrollRef.current += rawDy * -1.5;
    } else {
      // 1 finger move
      pendingMoveRef.current.dx += rawDx;
      pendingMoveRef.current.dy += rawDy;
    }

    scheduleFlush();
  };

  const handleTouchEnd = () => {
    // Flush any pending movement before checking tap
    flushMoveEvents();

    const elapsed = Date.now() - touchStartRef.current.time;
    const movedDist = Math.hypot(
      lastTouchRef.current.x - touchStartRef.current.x,
      lastTouchRef.current.y - touchStartRef.current.y,
    );

    // If quick tap with minimal movement (< 12px in < 260ms), register click
    if (elapsed < 260 && movedDist < 12) {
      if (touchStartRef.current.touches >= 2) {
        sendClick('right');
      } else {
        sendClick('left');
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white select-none animate-in fade-in duration-200">
      {/* Top Bar */}
      <div className="p-4 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <span>Wireless Trackpad</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </h3>
            <p className="text-[11px] text-slate-400">1-finger move • Tap to click • 2-finger scroll</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Sensitivity cycle */}
          <button
            type="button"
            onClick={() => setSensitivity((prev) => (prev === 1.2 ? 1.8 : prev === 1.8 ? 2.5 : 1.2))}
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
            <span>If prompt appeared on Mac, toggle on Terminal / Antigravity in Accessibility settings.</span>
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
        className="flex-1 relative bg-gradient-to-b from-slate-900 to-slate-950 touch-none flex flex-col items-center justify-center cursor-crosshair overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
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
            <p className="text-xs font-semibold text-slate-300">Drag surface to steer cursor</p>
            <p className="text-[10px] text-slate-400">1-finger drag = move • Tap = left click • 2-finger drag = scroll</p>
          </div>
        )}
      </div>

      {/* Dedicated Physical Mouse Buttons */}
      <div className="px-4 py-2 bg-slate-900/90 border-t border-slate-800 grid grid-cols-3 gap-2 shrink-0">
        <button
          type="button"
          onClick={() => sendClick('left')}
          className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-teal-600 text-slate-200 text-xs font-bold transition-all border border-slate-700 cursor-pointer shadow-xs active:scale-95"
        >
          Left Click
        </button>
        <button
          type="button"
          onClick={() => sendClick('double')}
          className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-teal-600 text-slate-200 text-xs font-bold transition-all border border-slate-700 cursor-pointer shadow-xs active:scale-95"
        >
          Double Click
        </button>
        <button
          type="button"
          onClick={() => sendClick('right')}
          className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-teal-600 text-slate-200 text-xs font-bold transition-all border border-slate-700 cursor-pointer shadow-xs active:scale-95"
        >
          Right Click
        </button>
      </div>

      {/* Presentation Clicker & Slide Toolbar */}
      <div className="p-4 bg-slate-900 border-t border-slate-800 shrink-0 space-y-2.5">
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
