import path from 'path';
import fs from 'fs';
import { env } from '../config/env.js';

const DISK_BUFFER_BYTES = 50 * 1024 * 1024; // 50 MB safety margin

/**
 * Strips path traversal sequences, control characters, and unsafe characters from filenames
 */
export function sanitizeFilename(rawName: string): string {
  if (!rawName || typeof rawName !== 'string') {
    return 'unnamed_file';
  }

  // Normalize Windows backslashes to forward slashes so basename works cross-platform
  const normalized = rawName.trim().replace(/\\/g, '/');
  let clean = path.basename(normalized);

  // Remove null bytes and non-printable control characters
  // eslint-disable-next-line no-control-regex
  clean = clean.replace(/[\x00-\x1F\x7F<>:"/\\|?*]/g, '_');

  // Strip leading dots and spaces to prevent hidden files or trailing dots
  clean = clean.replace(/^[\s.]+|[\s.]+$/g, '');

  // Prevent Windows reserved filenames (CON, PRN, AUX, NUL, COM1-9, LPT1-9)
  const reservedRegex = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  if (reservedRegex.test(clean)) {
    clean = `file_${clean}`;
  }

  if (!clean || clean.length === 0) {
    clean = 'unnamed_file';
  }

  // Ensure length does not exceed 255 bytes (standard filesystem limit)
  if (clean.length > 255) {
    const ext = path.extname(clean);
    const base = clean.slice(0, 255 - ext.length);
    clean = `${base}${ext}`;
  }

  return clean;
}

export class FileStorageService {
  private baseStorageDir: string;

  constructor(baseStorageDir: string = env.STORAGE_DIR) {
    this.baseStorageDir = baseStorageDir;
  }

  /**
   * Ensure root storage and transfers directories exist
   */
  public async ensureStorageDirs(): Promise<void> {
    const transfersDir = path.join(this.baseStorageDir, 'transfers');
    await fs.promises.mkdir(transfersDir, { recursive: true });
  }

  /**
   * Get the isolated directory for a specific transfer
   */
  public getTransferDir(transferId: string): string {
    // Sanitize transferId to prevent traversal
    const safeTransferId = transferId.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.baseStorageDir, 'transfers', safeTransferId);
  }

  /**
   * Get the destination file path for a transfer
   */
  public getTransferFilePath(transferId: string, sanitizedName: string): string {
    return path.join(this.getTransferDir(transferId), sanitizedName);
  }

  /**
   * Verify if the local storage device has enough free space for the incoming file
   */
  public async hasSufficientDiskSpace(requiredBytes: number): Promise<boolean> {
    try {
      await this.ensureStorageDirs();
      const stats = await fs.promises.statfs(this.baseStorageDir);
      const freeBytes = stats.bavail * stats.bsize;
      return freeBytes > requiredBytes + DISK_BUFFER_BYTES;
    } catch {
      // If statfs fails on rare platforms, fail-safe allow unless file exceeds system limits
      return true;
    }
  }

  /**
   * Cleanly remove all files associated with a transfer
   */
  public async deleteTransferFiles(transferId: string): Promise<boolean> {
    try {
      const transferDir = this.getTransferDir(transferId);
      if (fs.existsSync(transferDir)) {
        await fs.promises.rm(transferDir, { recursive: true, force: true });
        return true;
      }
      return false;
    } catch (err) {
      console.error(`[FileStorageService] Failed to clean up transfer ${transferId}:`, err);
      return false;
    }
  }
}

export const fileStorageService = new FileStorageService();
