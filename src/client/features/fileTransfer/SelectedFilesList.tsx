import React from 'react';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatFilename } from '../../utils/formatFilename.js';
import { FileText, Image, Film, Music, Archive, FileCode, X, Send, Trash2, ShieldAlert } from 'lucide-react';
import { PUBLIC_MAX_FILE_SIZE_BYTES } from '../../../shared/constants.js';

interface SelectedFilesListProps {
  files: File[];
  onRemoveFile: (index: number) => void;
  onClearFiles: () => void;
  onSend: () => void;
  isSending: boolean;
  disabled?: boolean;
  networkMode?: 'local' | 'internet';
}

function getFileIcon(type: string, name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  if (type.startsWith('image/')) return <Image className="w-4 h-4 text-purple-500" />;
  if (type.startsWith('video/')) return <Film className="w-4 h-4 text-blue-500" />;
  if (type.startsWith('audio/')) return <Music className="w-4 h-4 text-amber-500" />;
  if (ext === 'zip' || ext === 'tar' || ext === 'gz' || ext === 'rar')
    return <Archive className="w-4 h-4 text-amber-600" />;
  if (ext === 'js' || ext === 'ts' || ext === 'html' || ext === 'json' || ext === 'py')
    return <FileCode className="w-4 h-4 text-emerald-500" />;
  return <FileText className="w-4 h-4 text-slate-500" />;
}

export const SelectedFilesList: React.FC<SelectedFilesListProps> = ({
  files,
  onRemoveFile,
  onClearFiles,
  onSend,
  isSending,
  disabled = false,
  networkMode = 'local',
}) => {
  if (files.length === 0) return null;

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);
  const isInternetMode = networkMode === 'internet';
  const oversizedCount = isInternetMode
    ? files.filter((f) => f.size > PUBLIC_MAX_FILE_SIZE_BYTES).length
    : 0;
  const hasOversized = oversizedCount > 0;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Selected Files</h3>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
            {files.length}
          </span>
        </div>

        <button
          onClick={onClearFiles}
          disabled={isSending}
          className="text-xs text-slate-400 hover:text-rose-600 flex items-center gap-1 transition-colors disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear all</span>
        </button>
      </div>

      {/* Internet Mode Bandwidth Warning Banner */}
      {hasOversized && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-800 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-amber-900">Internet Mode File Limit</p>
            <p className="text-amber-700 leading-relaxed">
              {oversizedCount === 1 ? '1 file exceeds' : `${oversizedCount} files exceed`} the 2 GB limit for Internet sharing. Remove {oversizedCount === 1 ? 'it' : 'them'} to send over the public tunnel.
            </p>
          </div>
        </div>
      )}

      {/* Files List */}
      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
        {files.map((file, idx) => {
          const isFileOversized = isInternetMode && file.size > PUBLIC_MAX_FILE_SIZE_BYTES;

          return (
            <div
              key={`${file.name}_${file.size}_${idx}`}
              className={`flex items-center justify-between p-2.5 rounded-xl border transition-colors group ${
                isFileOversized
                  ? 'bg-rose-50/60 border-rose-200 hover:bg-rose-50'
                  : 'bg-slate-50 hover:bg-slate-100/70 border-slate-100'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/60 flex items-center justify-center shrink-0 shadow-xs">
                  {getFileIcon(file.type, file.name)}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800 truncate" title={file.name}>
                    {formatFilename(file.name, 34)}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <p className="text-[11px] text-slate-400">{formatBytes(file.size)}</p>
                    {isFileOversized && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-600 bg-rose-100/80 px-1.5 py-0.5 rounded-sm">
                        <ShieldAlert className="w-3 h-3 text-rose-600" />
                        <span>Exceeds 2 GB limit</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={() => onRemoveFile(idx)}
                disabled={isSending}
                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white transition-colors"
                title="Remove file"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer / Send CTA */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
        <div className="text-xs">
          <span className="text-slate-400 block">Total Size:</span>
          <span className="font-semibold text-slate-800">{formatBytes(totalSize)}</span>
        </div>

        <button
          onClick={onSend}
          disabled={disabled || isSending || hasOversized}
          className="flex-1 max-w-[200px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSending ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Sending...</span>
            </>
          ) : (
            <>
              <Send className="w-3.5 h-3.5" />
              <span>Send to Phone</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
