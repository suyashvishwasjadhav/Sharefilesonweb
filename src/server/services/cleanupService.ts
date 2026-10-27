import fs from 'fs';
import path from 'path';
import {
  COMPLETED_RETENTION_MS,
  READY_FILE_RETENTION_MS,
  STALE_TEMP_FILE_RETENTION_MS,
  TransferState,
} from '../../shared/constants.js';
import { env } from '../config/env.js';
import { transferService } from './transferService.js';
import { fileStorageService } from './fileStorageService.js';
import { sessionService } from './sessionService.js';

export interface CleanupStats {
  transfersRemoved: number;
  filesDeleted: number;
  orphanedDirsRemoved: number;
  sessionsPurged: number;
}

export class CleanupService {
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number;

  constructor(intervalMs: number = env.CLEANUP_INTERVAL_MS) {
    this.intervalMs = intervalMs;
  }

  /**
   * Start recurring background cleanup timer
   */
  public start(): void {
    if (this.timer) return;

    this.timer = setInterval(() => {
      this.runCleanupSweep().catch((err) => {
        console.error('[CleanupService] Error running cleanup sweep:', err);
      });
    }, this.intervalMs);

    // Ensure timer doesn't prevent process from exiting
    if (this.timer.unref) {
      this.timer.unref();
    }

    console.log(`[CleanupService] Scheduled background retention sweeps every ${this.intervalMs / 1000}s`);
  }

  /**
   * Stop recurring background timer
   */
  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Execute one cleanup sweep based on retention policies
   */
  public async runCleanupSweep(): Promise<CleanupStats> {
    const now = Date.now();
    const stats: CleanupStats = {
      transfersRemoved: 0,
      filesDeleted: 0,
      orphanedDirsRemoved: 0,
      sessionsPurged: 0,
    };

    const transfers = transferService.listTransfers();

    for (const transfer of transfers) {
      const ageMs = now - transfer.updatedAt.getTime();
      let shouldDelete = false;

      switch (transfer.status) {
        case TransferState.REJECTED:
        case TransferState.CANCELED:
        case TransferState.FAILED:
          // Immediately purge rejected, canceled, or failed transfers
          shouldDelete = true;
          break;

        case TransferState.COMPLETED:
          // Delete completed transfers after 15 minutes
          if (ageMs > COMPLETED_RETENTION_MS) {
            shouldDelete = true;
          }
          break;

        case TransferState.READY:
          // Delete unclaimed files after 30 minutes
          if (ageMs > READY_FILE_RETENTION_MS) {
            shouldDelete = true;
          }
          break;

        case TransferState.UPLOADING:
        case TransferState.DOWNLOADING:
          // Stale active transfers that were interrupted/abandoned for > 10m
          if (ageMs > STALE_TEMP_FILE_RETENTION_MS) {
            shouldDelete = true;
          }
          break;

        default:
          break;
      }

      if (shouldDelete) {
        await fileStorageService.deleteTransferFiles(transfer.transferId);
        transferService.deleteTransfer(transfer.transferId);
        stats.transfersRemoved++;
        stats.filesDeleted++;
      }
    }

    // Scan disk storage for any orphaned directories not in memory
    try {
      const transfersRootDir = path.join(env.STORAGE_DIR, 'transfers');
      if (fs.existsSync(transfersRootDir)) {
        const entries = await fs.promises.readdir(transfersRootDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const transferId = entry.name;
            const knownTransfer = transferService.getTransfer(transferId);
            if (!knownTransfer) {
              const orphanedPath = path.join(transfersRootDir, transferId);
              await fs.promises.rm(orphanedPath, { recursive: true, force: true });
              stats.orphanedDirsRemoved++;
            }
          }
        }
      }
    } catch (err) {
      console.warn('[CleanupService] Orphaned directory check encountered an error:', err);
    }

    // Purge expired sessions
    stats.sessionsPurged = sessionService.purgeExpiredSessions();

    if (stats.transfersRemoved > 0 || stats.orphanedDirsRemoved > 0 || stats.sessionsPurged > 0) {
      console.log(
        `[CleanupService] Sweep finished: ${stats.transfersRemoved} transfers deleted, ${stats.orphanedDirsRemoved} orphaned dirs removed, ${stats.sessionsPurged} sessions purged.`,
      );
    }

    return stats;
  }

  /**
   * Purge all temporary transfers on server shutdown
   */
  public async cleanupAllOnShutdown(): Promise<void> {
    this.stop();
    try {
      const transfersRootDir = path.join(env.STORAGE_DIR, 'transfers');
      if (fs.existsSync(transfersRootDir)) {
        const entries = await fs.promises.readdir(transfersRootDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            await fs.promises.rm(path.join(transfersRootDir, entry.name), {
              recursive: true,
              force: true,
            });
          }
        }
      }
      console.log('[CleanupService] All runtime temporary transfer storage cleaned up.');
    } catch (err) {
      console.error('[CleanupService] Failed to clean up storage on shutdown:', err);
    }
  }
}

export const cleanupService = new CleanupService();
