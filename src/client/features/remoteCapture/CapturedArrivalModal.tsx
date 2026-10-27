import { useState, useCallback } from 'react';
import {
  Check,
  Copy,
  Download,
  X,
  FileText,
  Sparkles,
  Camera,
  Video,
  Mic,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import type { CapturedItem } from './useRemoteCapture.js';
import { copyImageBlobToClipboard } from './useRemoteCapture.js';
import { formatBytes } from '../../utils/formatBytes.js';

interface CapturedArrivalModalProps {
  item: CapturedItem | null;
  onDismiss: () => void;
}

export function CapturedArrivalModal({ item, onDismiss }: CapturedArrivalModalProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const handleCopyClipboard = useCallback(async () => {
    if (!item) return;
    setIsCopying(true);
    setCopyError(null);

    const success = await copyImageBlobToClipboard(item.url, item.blob);
    setIsCopying(false);

    if (success) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 3000);
    } else {
      setCopyError('Browser clipboard permission denied. Try clicking Save instead.');
    }
  }, [item]);

  const handleDownload = useCallback(() => {
    if (!item) return;
    const link = document.createElement('a');
    link.href = item.url;
    link.download = item.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [item]);

  if (!item) return null;

  const headerIcon = item.isImage ? (
    <Camera className="w-4 h-4" />
  ) : item.isVideo ? (
    <Video className="w-4 h-4" />
  ) : item.isAudio ? (
    <Mic className="w-4 h-4" />
  ) : (
    <FileText className="w-4 h-4" />
  );

  const titleText = item.isImage
    ? 'Photo Received'
    : item.isVideo
      ? 'Video Recording Received'
      : item.isAudio
        ? 'Voice Note Received'
        : 'Document Received';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 max-w-lg w-full overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50/80 to-teal-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              {headerIcon}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-semibold text-slate-900 text-sm">{titleText}</h3>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-100/80 text-[10px] font-semibold text-emerald-700">
                  <Sparkles className="w-2.5 h-2.5" /> Instant
                </span>
              </div>
              <p className="text-xs text-slate-500">Captured and beamed directly over Wi-Fi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Preview */}
        <div className="p-6 space-y-4">
          {item.isImage ? (
            <div className="relative group rounded-xl overflow-hidden bg-slate-900/5 border border-slate-200/70 aspect-video flex items-center justify-center">
              <img
                src={item.url}
                alt={item.fileName}
                className="max-h-full max-w-full object-contain rounded-lg"
              />
            </div>
          ) : item.isVideo ? (
            <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              <video
                src={item.url}
                controls
                playsInline
                className="max-h-full max-w-full rounded-lg"
              />
            </div>
          ) : item.isAudio ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-6 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Mic className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">{item.fileName}</p>
              <audio src={item.url} controls className="w-full max-w-xs mt-2" />
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-6 flex flex-col items-center justify-center text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <FileText className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">{item.fileName}</p>
              <p className="text-xs text-slate-500">{formatBytes(item.fileSize)}</p>
            </div>
          )}

          {/* Metadata pill */}
          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span className="truncate max-w-[260px] font-medium text-slate-700" title={item.fileName}>
              {item.fileName}
            </span>
            <span>{formatBytes(item.fileSize)}</span>
          </div>

          {copyError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{copyError}</span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
          {item.isImage && (
            <button
              type="button"
              onClick={handleCopyClipboard}
              disabled={isCopying}
              className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs ${
                isCopied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white'
              }`}
            >
              {isCopying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Preparing...</span>
                </>
              ) : isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied! Ready to Paste (Cmd+V)</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Image to Clipboard</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer border border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700 ${
              item.isImage ? 'sm:w-auto' : 'flex-1 bg-indigo-600 text-white hover:bg-indigo-500 border-transparent'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save File</span>
          </button>
        </div>
      </div>
    </div>
  );
}
