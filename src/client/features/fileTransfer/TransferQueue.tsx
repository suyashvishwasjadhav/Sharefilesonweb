import React from 'react';
import { TransferProgress } from './TransferProgress.js';
import type { ActiveTransferItem } from './useTransfers.js';
import { Activity } from 'lucide-react';

interface TransferQueueProps {
  transfers: ActiveTransferItem[];
}

export const TransferQueue: React.FC<TransferQueueProps> = ({ transfers }) => {
  if (transfers.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Activity className="w-4 h-4 text-emerald-600" />
        <h3 className="text-sm font-semibold text-slate-900">Transfers</h3>
      </div>

      <div className="space-y-2.5">
        {transfers.map((item) => (
          <TransferProgress
            key={item.id}
            fileName={item.file.name}
            fileSize={item.file.size}
            bytesTransferred={item.bytesTransferred}
            speedBytesPerSec={item.speedBytesPerSec}
            status={item.status}
            direction="upload"
            error={item.error}
          />
        ))}
      </div>
    </div>
  );
};
