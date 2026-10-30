import React, { useRef, useState, useCallback } from 'react';
import { MousePointer, ChevronLeft, ChevronRight, Play, Square, X, Compass } from 'lucide-react';
import { getSocket } from '../../services/socketClient.js';

interface RemoteTrackpadModalProps {
  isOpen: boolean;
  sessionId?: string;
  onClose: () => void;
}

export const RemoteTrackpadModal: React.FC<RemoteTrackpadModalProps> = ({
  isOpen,
  sessionId,
  onClose,
}) => {
  const [clickFeedback, setClickFeedback] = useState<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number; touches: number }>({
    x: 0,
    y: 0,
    time: 0,
    touches: 0,
  });
  const lastTouchRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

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

  const sendClick = useCallback((button: 'left' | 'right' | 'double') => {
    if (!sessionId) return;
    triggerHaptic(button === 'right' ? 35 : 20);
    setClickFeedback(button === 'right' ? 'Right Click' : 'Left Click');
    setTimeout(() => setClickFeedback(null), 600);

    const socket = getSocket();
    if (socket.connected) {
      socket.emit('trackpad:click', { sessionId, button });
    }
  }, [sessionId, triggerHaptic]);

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
    const dx = (t.clientX - lastTouchRef.current.x) * 1.6;
    const dy = (t.clientY - lastTouchRef.current.y) * 1.6;

    lastTouchRef.current = { x: t.clientX, y: t.clientY };

    const socket = getSocket();
    if (!socket.connected) return;

    if (e.touches.length === 2) {
      // 2 finger scroll
      socket.emit('trackpad:scroll', {
        sessionId,
        dy: Math.round(dy * -1.5),
      });
    } else if (e.touches.length === 1) {
      // 1 finger move
      socket.emit('trackpad:move', {
        sessionId,
        dx: Math.round(dx),
        dy: Math.round(dy),
      });
    }
  };

  const handleTouchEnd = () => {
    const elapsed = Date.now() - touchStartRef.current.time;
    const movedDist = Math.hypot(
      lastTouchRef.current.x - touchStartRef.current.x,
      lastTouchRef.current.y - touchStartRef.current.y,
    );

    // If quick tap with minimal movement (< 10px in < 250ms), register click
    if (elapsed < 250 && movedDist < 12) {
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
      <div className="p-4 flex items-center justify-between border-b border-slate-800 bg-slate-900/90 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <span>Wireless Trackpad & Clicker</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </h3>
            <p className="text-[11px] text-slate-400">1-finger move • Tap to click • 2-finger scroll</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Touch Trackpad Area */}
      <div
        className="flex-1 relative bg-gradient-to-b from-slate-900 to-slate-950 touch-none flex flex-col items-center justify-center cursor-crosshair overflow-hidden border-b border-slate-800"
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
          <div className="px-4 py-2 rounded-xl bg-teal-500 text-slate-950 font-black text-sm shadow-xl animate-in zoom-in-95 duration-100">
            {clickFeedback}
          </div>
        ) : (
          <div className="text-center space-y-2 pointer-events-none opacity-40 px-4">
            <MousePointer className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-xs font-semibold text-slate-300">Drag to move mouse</p>
            <p className="text-[10px] text-slate-500">Tap for Left Click • 2-finger tap for Right Click • 2-finger drag to scroll</p>
            <p className="text-[9px] text-slate-600 max-w-xs mx-auto pt-1">
              Note: macOS requires Accessibility permission for Terminal in System Settings &gt; Privacy &amp; Security &gt; Accessibility.
            </p>
          </div>
        )}
      </div>

      {/* Presentation Clicker & Slide Toolbar */}
      <div className="p-4 bg-slate-900 border-t border-slate-800 shrink-0 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 px-1">
          <span>Presentation Clicker</span>
          <span>Keynote / PPT / YouTube</span>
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
