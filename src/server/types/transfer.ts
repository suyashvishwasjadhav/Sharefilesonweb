import type { TransferStateType } from '../../shared/constants.js';

export interface TransferRecord {
  transferId: string;
  sessionId: string;
  fileName: string;
  originalFileName: string;
  fileSize: number;
  fileType: string;
  status: TransferStateType;
  filePath: string;
  uploadToken: string;
  downloadToken: string;
  bytesTransferred: number;
  createdAt: Date;
  updatedAt: Date;
  error?: string;
}

export interface CreateOfferParams {
  sessionId: string;
  fileName: string;
  fileSize: number;
  fileType?: string;
}
