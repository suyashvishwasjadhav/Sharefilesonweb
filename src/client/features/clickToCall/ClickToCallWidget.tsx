import React, { useState } from 'react';
import { Phone, PhoneForwarded, KeyRound, Check } from 'lucide-react';

interface ClickToCallWidgetProps {
  onBeamNumber: (phone: string, contact?: string) => Promise<boolean>;
  onBeamCode: (code: string) => Promise<boolean>;
  isBeaming: boolean;
  successMsg: string | null;
  role?: 'laptop' | 'phone';
}

export const ClickToCallWidget: React.FC<ClickToCallWidgetProps> = ({
  onBeamNumber,
  onBeamCode,
  isBeaming,
  successMsg,
  role = 'laptop',
}) => {
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [contactInput, setContactInput] = useState<string>('');
  const [codeInput, setCodeInput] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'call' | 'code'>(role === 'phone' ? 'code' : 'call');

  const handleSendCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    const ok = await onBeamNumber(phoneInput, contactInput || undefined);
    if (ok) {
      setPhoneInput('');
      setContactInput('');
    }
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    const ok = await onBeamCode(codeInput);
    if (ok) {
      setCodeInput('');
    }
  };

  const isLaptop = role === 'laptop';
  const isPhone = role === 'phone';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-100">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {isPhone ? (
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 font-bold">
              <KeyRound className="w-4 h-4 text-indigo-600" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 font-bold">
              <Phone className="w-4 h-4 text-emerald-600" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900 leading-tight flex items-center gap-1.5 flex-wrap">
              <span>{isPhone ? 'Beam Verification Code' : 'Click to Call (PC to Phone)'}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${isPhone ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'}`}>
                {isPhone ? 'SMS / OTP' : 'Dialer'}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
              {isPhone
                ? 'Beam 2FA or SMS codes directly to your laptop clipboard'
                : 'Enter a number to beam it directly to mobile dialer'}
            </p>
          </div>
        </div>

        {/* Optional Manual Toggle only if role is ambiguous */}
        {!isLaptop && !isPhone && (
          <div className="flex items-center bg-slate-200/60 p-0.5 rounded-lg text-xs font-semibold shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('call')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                activeTab === 'call' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Call Dialer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                activeTab === 'code' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              SMS Codes
            </button>
          </div>
        )}
      </div>

      {/* Success Notification */}
      {successMsg && (
        <div className="px-3.5 sm:px-4 py-2 bg-emerald-50 border-b border-emerald-100 text-emerald-800 text-xs font-medium flex items-center gap-2 animate-in fade-in">
          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate">{successMsg}</span>
        </div>
      )}

      {/* Laptop Mode: Beam Phone Number to Phone Dialer */}
      {(isLaptop || activeTab === 'call') && !isPhone && (
        <form onSubmit={handleSendCall} className="p-3.5 sm:p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Phone Number to Dial
              </label>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+1 (555) 019-2834"
                className="w-full h-10 px-3 text-xs sm:text-sm font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-hidden transition-all shadow-2xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Contact Name (Optional)
              </label>
              <input
                type="text"
                value={contactInput}
                onChange={(e) => setContactInput(e.target.value)}
                placeholder="e.g. Doctor / Bank"
                className="w-full h-10 px-3 text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 outline-hidden transition-all shadow-2xs"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <p className="text-[11px] text-slate-400">
              Pops up instantly on phone with a 1-tap dialer launch
            </p>
            <button
              type="submit"
              disabled={isBeaming || !phoneInput.trim()}
              className="h-10 px-4 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation self-stretch sm:self-auto shrink-0"
            >
              <PhoneForwarded className="w-3.5 h-3.5" />
              <span>{isBeaming ? 'Beaming...' : 'Beam to Phone'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Phone Mode: Beam Verification Code to Laptop */}
      {(isPhone || activeTab === 'code') && !isLaptop && (
        <form onSubmit={handleSendCode} className="p-3.5 sm:p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Verification Code / OTP from SMS
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Enter 4-8 digit code (e.g. 748192)"
                className="flex-1 min-w-0 h-10 px-3 text-sm font-mono tracking-widest text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 outline-hidden transition-all shadow-2xs"
              />
              <button
                type="submit"
                disabled={isBeaming || !codeInput.trim()}
                className="h-10 px-3.5 sm:px-4 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isBeaming ? 'Beaming...' : 'Beam to Laptop'}</span>
                <span className="sm:hidden inline">{isBeaming ? '...' : 'Beam'}</span>
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Pops up as a floating 1-click copy badge on your laptop screen.
          </p>
        </form>
      )}
    </div>
  );
};
