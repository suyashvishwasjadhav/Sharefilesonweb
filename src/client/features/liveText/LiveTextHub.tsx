import React, { useState, useRef } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  FileText,
  Globe,
  Phone,
  Code,
  Trash2,
  Clipboard,
  Send,
  Sparkles,
  Clock,
  BookmarkPlus,
  Loader2,
  PhoneForwarded,
} from 'lucide-react';
import type { TextSnippet } from '../../../shared/socketTypes.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { ClickToCallWidget } from '../clickToCall/index.js';

interface LiveTextHubProps {
  scratchpad: string;
  lastAuthor?: string;
  lastUpdatedAt?: number;
  isSyncing: boolean;
  snippets: TextSnippet[];
  onUpdateScratchpad: (text: string) => void;
  onClearScratchpad: () => void;
  onSendSnippet: (text: string) => Promise<boolean>;
  onPasteAndSend: () => Promise<boolean>;
  onDeleteSnippet: (id: string) => void;
  onClearAllSnippets: () => void;
  clickToCall?: {
    beamNumber: (phone: string, contact?: string) => Promise<boolean>;
    beamCode: (code: string) => Promise<boolean>;
    isBeaming: boolean;
    beamedSuccessMsg: string | null;
  };
  deviceRole?: 'laptop' | 'phone';
}

export const LiveTextHub: React.FC<LiveTextHubProps> = ({
  scratchpad,
  lastAuthor,
  lastUpdatedAt,
  isSyncing,
  snippets,
  onUpdateScratchpad,
  onClearScratchpad,
  onSendSnippet,
  onPasteAndSend,
  onDeleteSnippet,
  onClearAllSnippets,
  clickToCall,
  deviceRole = 'laptop',
}) => {
  const [newSnippetText, setNewSnippetText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isPasting, setIsPasting] = useState(false);
  const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);
  const [copiedPad, setCopiedPad] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleCopyPad = async () => {
    if (!scratchpad) return;
    const ok = await copyToClipboard(scratchpad);
    if (ok) {
      setCopiedPad(true);
      setTimeout(() => setCopiedPad(false), 2000);
    }
  };

  const handleCopySnippet = async (snippet: TextSnippet) => {
    const ok = await copyToClipboard(snippet.content);
    if (ok) {
      setCopiedSnippetId(snippet.id);
      setTimeout(() => setCopiedSnippetId(null), 2000);
    }
  };

  const handleSavePadAsSnippet = async () => {
    if (!scratchpad.trim()) return;
    await onSendSnippet(scratchpad.trim());
  };

  const handleSendSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = newSnippetText.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    try {
      const ok = await onSendSnippet(trimmed);
      if (ok) {
        setNewSnippetText('');
      }
    } finally {
      setIsSending(false);
    }
  };

  const handlePasteClick = async () => {
    if (isPasting) return;
    setIsPasting(true);
    try {
      const ok = await onPasteAndSend();
      if (!ok) {
        inputRef.current?.focus();
      }
    } finally {
      setIsPasting(false);
    }
  };

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const charCount = scratchpad.length;
  const wordCount = scratchpad.trim() ? scratchpad.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in">
      {/* ─────────────────────────────────────────────────────────── */}
      {/* SECTION 1: LIVE REAL-TIME COLLABORATIVE SCRATCHPAD           */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-100">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-slate-900 leading-tight">Live Shared Scratchpad</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60 shrink-0">
                  <span className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${isSyncing ? 'animate-ping' : ''}`}></span>
                  <span>{isSyncing ? 'Syncing...' : 'Live Mirror'}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
                {lastAuthor
                  ? `Last edited by ${lastAuthor} at ${formatTime(lastUpdatedAt || Date.now())}`
                  : 'Type or paste — mirrored on connected devices in real time'}
              </p>
            </div>
          </div>

          {/* Quick Pad Action Buttons */}
          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleCopyPad}
              disabled={!scratchpad}
              className="h-8 px-2.5 sm:px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-200/90 rounded-lg transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer touch-manipulation"
              title="Copy entire scratchpad text"
            >
              {copiedPad ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700 font-semibold">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copy Pad</span>
                  <span className="sm:hidden inline">Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSavePadAsSnippet}
              disabled={!scratchpad.trim()}
              className="h-8 px-2.5 sm:px-3 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-200/80 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer touch-manipulation"
              title="Save current scratchpad into snippet feed below"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save as Snippet</span>
              <span className="sm:hidden inline">Save</span>
            </button>

            <button
              type="button"
              onClick={onClearScratchpad}
              disabled={!scratchpad}
              className="w-8 h-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 active:bg-rose-100 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer touch-manipulation shrink-0"
              title="Clear scratchpad"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Text Area */}
        <div className="p-3.5 sm:p-4">
          <textarea
            ref={textareaRef}
            value={scratchpad}
            onChange={(e) => onUpdateScratchpad(e.target.value)}
            placeholder="Type or paste anything here... Mirrored on connected phone and laptop with sub-15ms sync."
            rows={5}
            className="w-full min-h-[130px] sm:min-h-[120px] text-xs sm:text-sm text-slate-800 placeholder-slate-400 bg-transparent resize-y outline-hidden focus:ring-0 leading-relaxed font-sans"
          />

          {/* Footer Metadata */}
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400 gap-2">
            <span className="truncate">Sub-15ms direct P2P sync</span>
            <div className="flex items-center gap-2 shrink-0">
              <span>{wordCount} words</span>
              <span>•</span>
              <span>{charCount} chars</span>
            </div>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────── */}
      {/* SECTION 2: CLICK TO CALL & VERIFICATION CODES WIDGET        */}
      {/* ─────────────────────────────────────────────────────────── */}
      {clickToCall && (
        <ClickToCallWidget
          onBeamNumber={clickToCall.beamNumber}
          onBeamCode={clickToCall.beamCode}
          isBeaming={clickToCall.isBeaming}
          successMsg={clickToCall.beamedSuccessMsg}
          role={deviceRole}
        />
      )}

      {/* ─────────────────────────────────────────────────────────── */}
      {/* SECTION 3: INSTANT SNIPPETS & CLIPBOARD FEED                */}
      {/* ─────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold shrink-0">
              <Clipboard className="w-4 h-4 text-purple-600" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-900 leading-tight truncate">Instant Snippets & Links</h3>
              <p className="text-[11px] text-slate-500 line-clamp-1 sm:line-clamp-none">Push individual text, passwords, or links with 1-click actions</p>
            </div>
          </div>

          {snippets.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-slate-500 font-medium">{snippets.length} items</span>
              <button
                type="button"
                onClick={onClearAllSnippets}
                className="text-[11px] text-slate-400 hover:text-rose-600 py-1 px-1.5 rounded-md hover:bg-rose-50 transition-colors cursor-pointer touch-manipulation"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Quick Push Bar */}
        <div className="p-3.5 sm:p-4 border-b border-slate-100 bg-white">
          <form onSubmit={handleSendSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                type="text"
                value={newSnippetText}
                onChange={(e) => setNewSnippetText(e.target.value)}
                placeholder="Send link, code, or message..."
                className="w-full h-10 px-3.5 text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200/90 rounded-xl focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-hidden transition-all shadow-2xs"
              />
            </div>

            {/* Paste & Send Button (Reads device clipboard with 1 tap) */}
            <button
              type="button"
              onClick={handlePasteClick}
              disabled={isPasting}
              className="h-10 px-3 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer touch-manipulation disabled:opacity-50"
              title="Read clipboard and send immediately"
            >
              {isPasting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clipboard className="w-3.5 h-3.5 text-slate-600" />
              )}
              <span className="hidden sm:inline">Paste & Send</span>
            </button>

            {/* Send Button */}
            <button
              type="submit"
              disabled={!newSnippetText.trim() || isSending}
              className="h-10 px-3.5 sm:px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer touch-manipulation disabled:cursor-not-allowed"
            >
              {isSending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Send</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Snippets Stream List */}
        <div className="p-3.5 sm:p-4 space-y-3 max-h-[420px] overflow-y-auto">
          {snippets.length === 0 ? (
            <div className="py-8 text-center space-y-2 text-slate-400">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <FileText className="w-5 h-5 text-slate-400" />
              </div>
              <p className="text-xs font-medium text-slate-600">No snippets in this session yet</p>
              <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                Type above, press Enter, or tap "Paste & Send" to beam links and notes between your phone and laptop.
              </p>
            </div>
          ) : (
            snippets.map((item) => (
              <div
                key={item.id}
                className="group p-3 sm:p-3.5 bg-slate-50/70 hover:bg-slate-50 border border-slate-200/70 rounded-xl transition-all shadow-2xs space-y-2.5"
              >
                {/* Snippet Header: Type, Sender & Timestamp on Left, Delete on Right */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/60 text-[11px]">
                  {/* Left: Type tag, Sender & Timestamp */}
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                    {item.type === 'url' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-purple-700 bg-purple-50 border border-purple-200/60 shrink-0">
                        <Globe className="w-3 h-3 text-purple-600" />
                        <span>Link</span>
                      </span>
                    ) : item.type === 'phone' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/60 shrink-0">
                        <Phone className="w-3 h-3 text-emerald-600" />
                        <span>Phone</span>
                      </span>
                    ) : item.type === 'code' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/60 shrink-0">
                        <Code className="w-3 h-3 text-indigo-600" />
                        <span>Code</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-slate-700 bg-slate-200/60 border border-slate-200/90 shrink-0">
                        <FileText className="w-3 h-3 text-slate-500" />
                        <span>Text</span>
                      </span>
                    )}

                    <span className="text-slate-600 font-medium truncate max-w-[100px] sm:max-w-[160px]">
                      {item.senderName}
                    </span>
                    <span className="text-slate-400 flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>{formatTime(item.timestamp)}</span>
                    </span>
                  </div>

                  {/* Right: Delete Action Button */}
                  <button
                    type="button"
                    onClick={() => onDeleteSnippet(item.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 active:bg-rose-100 rounded-lg transition-colors cursor-pointer shrink-0 -mr-1 touch-manipulation"
                    title="Delete snippet"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Snippet Content */}
                <div className="text-xs sm:text-sm text-slate-900 leading-relaxed break-words [overflow-wrap:anywhere] font-sans selection:bg-emerald-100 max-h-80 overflow-y-auto">
                  {item.type === 'url' ? (
                    <a
                      href={item.content}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 hover:text-emerald-800 underline underline-offset-2 font-mono text-xs break-all"
                    >
                      {item.content}
                    </a>
                  ) : item.type === 'code' ? (
                    <pre className="font-mono text-xs bg-slate-100/90 text-slate-800 p-2.5 rounded-lg overflow-x-auto border border-slate-200/60 select-all">
                      {item.content}
                    </pre>
                  ) : (
                    <p className="whitespace-pre-wrap select-all">{item.content}</p>
                  )}
                </div>

                {/* Snippet Actions Footer Bar (Open, Beam, Dial, Copy) */}
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200/50">
                  {item.type === 'url' && (
                    <a
                      href={item.content}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-8 px-2.5 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 active:bg-purple-200 border border-purple-200/80 rounded-lg transition-colors flex items-center gap-1 cursor-pointer touch-manipulation"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open</span>
                    </a>
                  )}

                  {item.type === 'phone' && (
                    <>
                      {clickToCall && (
                        <button
                          type="button"
                          onClick={() => clickToCall.beamNumber(item.content)}
                          className="h-8 px-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-200/80 rounded-lg transition-colors flex items-center gap-1 cursor-pointer touch-manipulation"
                          title="Beam number to phone dialer"
                        >
                          <PhoneForwarded className="w-3 h-3 text-emerald-600" />
                          <span>Beam</span>
                        </button>
                      )}
                      <a
                        href={`tel:${item.content.replace(/\s+/g, '')}`}
                        className="h-8 px-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 border border-slate-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer touch-manipulation"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Dial</span>
                      </a>
                    </>
                  )}

                  {/* Prominent Copy Button */}
                  <button
                    type="button"
                    onClick={() => handleCopySnippet(item)}
                    className="h-8 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 active:bg-slate-200 border border-slate-200/90 rounded-lg transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer touch-manipulation"
                    title="Copy to clipboard"
                  >
                    {copiedSnippetId === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700 font-bold">Copied!</span>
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
            ))
          )}
        </div>
      </div>
    </div>
  );
};
