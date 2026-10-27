import React from 'react';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatSpeed } from '../../utils/formatSpeed.js';
import { formatDuration } from '../../utils/formatDuration.js';
import { formatFilename } from '../../utils/formatFilename.js';
import { X, CheckCircle2, AlertTriangle, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import type { TransferStateType } from '../../../shared/constants.js';

interface TransferProgressProps {
  fileName: string;
  fileSize: number;
  bytesTransferred: number;
  speedBytesPerSec: number;
  status: TransferStateType;
  direction?: 'upload' | 'download';
  error?: string;
  onCancel?: () => void;
}

export const TransferProgress: React.FC<TransferProgressProps> = ({
  fileName,
  fileSize,
  bytesTransferred,
  speedBytesPerSec,
  status,
  direction = 'upload',
  error,
  onCancel,
}) => {
  const percent = fileSize > 0 ? Math.min(100, Math.round((bytesTransferred / fileSize) * 100)) : 0;
  const speed = formatSpeed(speedBytesPerSec);
  const remainingBytes = Math.max(0, fileSize - bytesTransferred);
  const remainingSec = speedBytesPerSec > 0 ? remainingBytes / speedBytesPerSec : 0;

  const isCompleted = status === 'completed';
  const isFailed = status === 'failed' || status === 'canceled';
  const isActive = status === 'uploading' || status === 'downloading';

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isCompleted
                ? 'bg-emerald-50 text-emerald-600'
                : isFailed
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-slate-100 text-slate-700'
            }`}
          >
            {isCompleted ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : isFailed ? (
              <AlertTriangle className="w-5 h-5 text-rose-500" />
            ) : direction === 'upload' ? (
              <ArrowUpRight className="w-5 h-5" />
            ) : (
              <ArrowDownLeft className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0">
            <h4 className="text-sm font-medium text-slate-900 truncate" title={fileName}>
              {formatFilename(fileName, 32)}
            </h4>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
              <span>{formatBytes(bytesTransferred)}</span>
              <span>/</span>
              <span>{formatBytes(fileSize)}</span>
              {isActive && (
                <>
                  <span>•</span>
                  <span className="font-medium text-emerald-600">{percent}%</span>
                </>
              )}
            </p>
          </div>
        </div>

        {isActive && onCancel && (
          <button
            onClick={onCancel}
            aria-label="Cancel transfer"
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 rounded-full ${
            isCompleted
              ? 'bg-emerald-500'
              : isFailed
                ? 'bg-rose-500'
                : 'bg-emerald-600'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Speed & Remaining Time Metrics */}
      {isActive && (
        <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5">
          <span className="font-medium text-slate-700">{speed.combinedText}</span>
          <span>ETA: {formatDuration(remainingSec)}</span>
        </div>
      )}

      {isCompleted && (
        <p className="text-xs font-medium text-emerald-600 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" /> Transfer complete
        </p>
      )}

      {isFailed && (
        <p className="text-xs text-rose-600">
          {error || 'Transfer failed or was canceled'}
        </p>
      )}
    </div>
  );
};
