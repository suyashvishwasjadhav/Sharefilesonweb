import React from 'react';
import { formatBytes } from '../../utils/formatBytes.js';
import { formatFilename } from '../../utils/formatFilename.js';
import { XCircle, CheckCircle, FileText, Image, Film, Music, Archive, FileCode } from 'lucide-react';
import type { FileMetadata } from '../../../shared/socketTypes.js';

interface IncomingTransferDialogProps {
  offer: FileMetadata | null;
  onAccept: (transferId: string) => void;
  onDecline: (transferId: string) => void;
}

function getFileTypeIcon(type: string, name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  if (type.startsWith('image/')) return <Image className="w-8 h-8 text-purple-600" />;
  if (type.startsWith('video/')) return <Film className="w-8 h-8 text-blue-600" />;
  if (type.startsWith('audio/')) return <Music className="w-8 h-8 text-amber-600" />;
  if (ext === 'zip' || ext === 'tar' || ext === 'gz' || ext === 'rar')
    return <Archive className="w-8 h-8 text-amber-600" />;
  if (ext === 'js' || ext === 'ts' || ext === 'html' || ext === 'json' || ext === 'py')
    return <FileCode className="w-8 h-8 text-emerald-600" />;
  return <FileText className="w-8 h-8 text-slate-600" />;
}

export const IncomingTransferDialog: React.FC<IncomingTransferDialogProps> = ({
  offer,
  onAccept,
  onDecline,
}) => {
  if (!offer) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200/90 max-w-sm w-full p-6 text-center space-y-5 animate-in zoom-in-95 duration-200">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200/60 flex items-center justify-center mx-auto shadow-xs">
          {getFileTypeIcon(offer.fileType, offer.fileName)}
        </div>

        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold mb-2">
            Incoming Transfer
          </span>
          <h3 className="text-base font-semibold text-slate-900 break-words" title={offer.fileName}>
            {formatFilename(offer.fileName, 32)}
          </h3>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            {formatBytes(offer.fileSize)}
          </p>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
          A connected device wants to transfer this file over local Wi-Fi.
        </p>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3 pt-2">
          <button
            onClick={() => onDecline(offer.transferId)}
            className="flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-medium text-xs transition-colors"
          >
            <XCircle className="w-4 h-4 text-slate-500" />
            <span>Decline</span>
          </button>

          <button
            onClick={() => onAccept(offer.transferId)}
            className="flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-medium text-xs shadow-xs transition-colors"
          >
            <CheckCircle className="w-4 h-4" />
            <span>Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
};
