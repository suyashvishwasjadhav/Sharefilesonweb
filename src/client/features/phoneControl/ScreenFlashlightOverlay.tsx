import React from 'react';
import { SunMedium, Power } from 'lucide-react';

interface ScreenFlashlightOverlayProps {
  isActive: boolean;
  onTurnOff: () => void;
}

export const ScreenFlashlightOverlay: React.FC<ScreenFlashlightOverlayProps> = ({
  isActive,
  onTurnOff,
}) => {
  if (!isActive) return null;

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col items-center justify-between p-6 select-none animate-in fade-in duration-150">
      <div className="pt-8 text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-bold border border-slate-300">
          <SunMedium className="w-4 h-4 text-amber-500" />
          <span>Screen Flashlight Active</span>
        </div>
        <p className="text-xs text-slate-400">Display at full brightness</p>
      </div>

      <div className="w-full max-w-xs pb-10">
        <button
          type="button"
          onClick={onTurnOff}
          className="w-full py-4 px-6 rounded-2xl bg-slate-900 hover:bg-black text-white font-bold text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Power className="w-4 h-4" />
          <span>Turn Off Light</span>
        </button>
      </div>
    </div>
  );
};

