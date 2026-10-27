import crypto from 'crypto';
import { TransferState, type TransferStateType } from '../../shared/constants.js';
import type { TransferRecord, CreateOfferParams } from '../types/transfer.js';
import { sanitizeFilename, fileStorageService } from './fileStorageService.js';

export class TransferService {
  private transfers = new Map<string, TransferRecord>();

  /**
   * Create an initial transfer offer record
   */
  public createTransferOffer(params: CreateOfferParams): TransferRecord {
    const transferId = crypto.randomUUID();
    const sanitizedName = sanitizeFilename(params.fileName);
    const filePath = fileStorageService.getTransferFilePath(transferId, sanitizedName);
    const now = new Date();

    const uploadToken = `up_${crypto.randomBytes(16).toString('base64url')}`;
    const downloadToken = `dl_${crypto.randomBytes(16).toString('base64url')}`;

    const record: TransferRecord = {
      transferId,
      sessionId: params.sessionId,
      fileName: sanitizedName,
      originalFileName: params.fileName,
      fileSize: params.fileSize,
      fileType: params.fileType || 'application/octet-stream',
      status: TransferState.OFFERED,
      filePath,
      uploadToken,
      downloadToken,
      bytesTransferred: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.transfers.set(transferId, record);
    return record;
  }

  public getTransfer(transferId: string): TransferRecord | null {
    return this.transfers.get(transferId) || null;
  }

  public acceptTransfer(transferId: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer || transfer.status !== TransferState.OFFERED) return false;

    transfer.status = TransferState.ACCEPTED;
    transfer.updatedAt = new Date();
    return true;
  }

  public rejectTransfer(transferId: string, reason?: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.REJECTED;
    transfer.error = reason || 'Declined by receiver';
    transfer.updatedAt = new Date();
    return true;
  }

  public cancelTransfer(transferId: string, reason?: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.CANCELED;
    transfer.error = reason || 'Transfer canceled';
    transfer.updatedAt = new Date();
    return true;
  }

  public verifyUploadAuth(transferId: string, uploadToken: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    const allowedStatus: TransferStateType[] = [TransferState.ACCEPTED, TransferState.UPLOADING];
    return allowedStatus.includes(transfer.status) && transfer.uploadToken === uploadToken;
  }

  public markUploadStarted(transferId: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.UPLOADING;
    transfer.updatedAt = new Date();
    return true;
  }

  public markUploadReady(transferId: string, bytesWritten: number): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.READY;
    transfer.bytesTransferred = bytesWritten;
    transfer.updatedAt = new Date();
    return true;
  }

  public verifyDownloadAuth(transferId: string, downloadToken: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    const allowedStatus: TransferStateType[] = [
      TransferState.READY,
      TransferState.DOWNLOADING,
      TransferState.COMPLETED,
    ];

    return allowedStatus.includes(transfer.status) && transfer.downloadToken === downloadToken;
  }

  public markDownloadStarted(transferId: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.DOWNLOADING;
    transfer.updatedAt = new Date();
    return true;
  }

  public markTransferCompleted(transferId: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.COMPLETED;
    transfer.updatedAt = new Date();
    return true;
  }

  public markTransferFailed(transferId: string, error: string): boolean {
    const transfer = this.transfers.get(transferId);
    if (!transfer) return false;

    transfer.status = TransferState.FAILED;
    transfer.error = error;
    transfer.updatedAt = new Date();
    return true;
  }

  public listTransfers(): TransferRecord[] {
    return Array.from(this.transfers.values());
  }

  public deleteTransfer(transferId: string): boolean {
    return this.transfers.delete(transferId);
  }

  /**
   * Purge all transfer records and disk staging files for a terminated session
   */
  public async purgeSessionTransfers(sessionId: string): Promise<number> {
    let count = 0;
    for (const [transferId, record] of Array.from(this.transfers.entries())) {
      if (record.sessionId === sessionId) {
        await fileStorageService.deleteTransferFiles(transferId);
        this.transfers.delete(transferId);
        count++;
      }
    }
    return count;
  }

  public clear(): void {
    this.transfers.clear();
  }
}

export const transferService = new TransferService();
